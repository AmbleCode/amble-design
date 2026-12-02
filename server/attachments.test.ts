import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PluginAttachmentSearchPayloadSchema } from "@amble/plugin";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, expect, test } from "vitest";
import { DESIGN_ATTACHMENT_INLINE_BYTES, designAttachments } from "../shared/attachments";
import { designAgentOperationNames } from "../shared/actions";
import { searchDesignAttachments } from "./attachments";
import { createDesignService, type DesignService } from "./design-service";

const scope = { projectId: "project-1", workspaceId: "workspace-1" };
const html = "<!doctype html><html><body><h1>Pricing</h1></body></html>";

function contextFor(
  workspaces: Record<string, { projectId: string; archivingAt?: number | null }>,
) {
  return {
    paseo: {
      workspaces: {
        ref: (id: string) => ({
          refresh: async () =>
            workspaces[id] ? { id, archivingAt: null, ...workspaces[id] } : null,
        }),
      },
    },
  } as unknown as PluginHandlerContext;
}

const context = contextFor({ "workspace-1": { projectId: "project-1" } });
let dataDirectory: string;
let service: DesignService;

beforeEach(async () => {
  dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-design-attach-"));
  service = createDesignService({ dataDirectory });
  const first = await service.create(scope, context, {
    title: "Pricing page",
    kind: "page",
    html,
    expectedRevision: 1,
  });
  await service.create(scope, context, {
    title: "Launch deck",
    kind: "deck",
    html: `<!doctype html><html><body>${"x".repeat(DESIGN_ATTACHMENT_INLINE_BYTES)}</body></html>`,
    expectedRevision: first.snapshot.revision,
  });
});

afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
});

test("lists this workspace's designs as attachments with a non-network reference URL", async () => {
  const payload = PluginAttachmentSearchPayloadSchema.parse(
    await searchDesignAttachments(service, { query: "", workspaceId: "workspace-1" }, context),
  );
  expect(payload.items.map((item) => item.title).sort()).toEqual(["Launch deck", "Pricing page"]);
  const page = payload.items.find((item) => item.title === "Pricing page")!;
  expect(page.url).toBe("amble-design://artifact/project-1/workspace-1/pricing-page?revision=1");
  expect(page.url.startsWith("http")).toBe(false);
  expect(page.resourceType).toBe("design-artifact");
  expect(page.text).toContain("read_design_artifact");
  expect(page.text).toContain(html);
  const deck = payload.items.find((item) => item.title === "Launch deck")!;
  expect(deck.text).toContain("is not inlined");
  expect(deck.text).not.toContain("xxxx");
});

test("filters by query", async () => {
  const payload = await searchDesignAttachments(
    service,
    { query: "deck", workspaceId: "workspace-1" },
    context,
  );
  expect(payload.items.map((item) => item.title)).toEqual(["Launch deck"]);
});

test("resolves the project from the host and never returns another workspace's designs", async () => {
  const other = contextFor({
    "workspace-1": { projectId: "project-1" },
    "workspace-2": { projectId: "project-1" },
  });
  expect(
    (await searchDesignAttachments(service, { query: "", workspaceId: "workspace-2" }, other))
      .items,
  ).toEqual([]);
  await expect(
    searchDesignAttachments(service, { query: "", workspaceId: "missing" }, context),
  ).rejects.toThrow("LYRE_DESIGN_SCOPE_DENIED");
  const archiving = contextFor({ "workspace-1": { projectId: "project-1", archivingAt: 1 } });
  await expect(
    searchDesignAttachments(service, { query: "", workspaceId: "workspace-1" }, archiving),
  ).rejects.toThrow("LYRE_DESIGN_SCOPE_DENIED");
});

test("the composer source is not an agent operation", () => {
  expect(designAttachments.search.name).toBe("search_design_attachments");
  expect(designAttachments.search).not.toHaveProperty("agent");
  expect(designAgentOperationNames).not.toContain("search_design_attachments");
});
