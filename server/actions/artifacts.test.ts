import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  artifactOperationNames,
  createDesignArtifact,
  deleteDesignArtifact,
  importDesignMarkup,
  listDesignArtifacts,
  readDesignArtifact,
  redoDesignEdit,
  renameDesignArtifact,
  undoDesignEdit,
  updateDesignArtifact,
} from "../../shared/actions/artifacts";
import { createDesignService, type DesignService } from "../design-service";
import { registerArtifactActions } from "./artifacts";
import type { DesignActionContext } from "./context";

const scope = { projectId: "p", workspaceId: "w" };
const host = {
  amble: {
    workspaces: {
      ref: (id: string) => ({ refresh: async () => ({ id, projectId: "p", archivingAt: null }) }),
    },
  },
} as unknown as PluginHandlerContext;
const PAGE = (text: string) => `<!doctype html><html><body><h1>${text}</h1></body></html>`;

let dataDirectory: string;
let service: DesignService;
let handlers: Map<string, (input: unknown, context: unknown) => unknown>;

beforeEach(async () => {
  dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-design-artifact-actions-"));
  service = createDesignService({ dataDirectory, now: () => 1_700_000_000_000 });
  handlers = new Map();
  registerArtifactActions(
    { handle: ((c: { name: string }, h: never) => handlers.set(c.name, h)) as never },
    { service, presets: {} as never } as DesignActionContext,
  );
});
afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
});

const call = async (
  contract: { name: string; input: { parse(value: unknown): unknown } },
  input: object,
) => (await handlers.get(contract.name)!(contract.input.parse(input), host)) as any;

describe("artifact actions", () => {
  test("register the agent operations plus attachment search", () => {
    expect([...handlers.keys()].sort()).toEqual(
      [...artifactOperationNames, "search_design_attachments"].sort(),
    );
  });

  test("an empty workspace lists no designs at revision 1", async () => {
    const snapshot = await call(listDesignArtifacts, scope);
    expect(snapshot.artifacts).toEqual([]);
    expect(snapshot.revision).toBe(1);
  });

  test("create, read, update, rename, undo, redo and delete work end to end", async () => {
    const created = await call(createDesignArtifact, {
      ...scope,
      title: "Landing Page",
      kind: "page",
      html: PAGE("One"),
      expectedRevision: 1,
    });
    expect(created.document.artifact).toMatchObject({ id: "landing-page", title: "Landing Page", revision: 1 });
    const read = await call(readDesignArtifact, { ...scope, artifactId: "landing-page" });
    expect(read.html).toBe(PAGE("One"));

    const updated = await call(updateDesignArtifact, {
      ...scope,
      artifactId: "landing-page",
      html: PAGE("Two"),
      expectedRevision: created.snapshot.revision,
    });
    expect(updated.document.artifact.revision).toBe(2);

    const renamed = await call(renameDesignArtifact, {
      ...scope,
      artifactId: "landing-page",
      title: "Home",
      expectedRevision: updated.snapshot.revision,
    });
    expect(renamed.snapshot.artifacts[0].title).toBe("Home");

    // History is shared across the workspace: the newest step (the rename) is undone first.
    const unrenamed = await call(undoDesignEdit, {
      ...scope,
      artifactId: "landing-page",
      expectedRevision: renamed.snapshot.revision,
    });
    expect(unrenamed.snapshot.artifacts[0].title).toBe("Landing Page");
    expect(unrenamed.document.html).toBe(PAGE("Two"));
    const undone = await call(undoDesignEdit, {
      ...scope,
      artifactId: "landing-page",
      expectedRevision: unrenamed.snapshot.revision,
    });
    expect(undone.document.html).toBe(PAGE("One"));
    const redone = await call(redoDesignEdit, {
      ...scope,
      artifactId: "landing-page",
      expectedRevision: undone.snapshot.revision,
    });
    expect(redone.document.html).toBe(PAGE("Two"));

    const removed = await call(deleteDesignArtifact, {
      ...scope,
      artifactId: "landing-page",
      expectedRevision: redone.snapshot.revision,
    });
    expect(removed.snapshot.artifacts).toEqual([]);
    await expect(call(readDesignArtifact, { ...scope, artifactId: "landing-page" })).rejects.toThrow(
      "LYRE_DESIGN_ARTIFACT_NOT_FOUND",
    );
  });

  test("a stale revision conflicts and changes nothing", async () => {
    const created = await call(createDesignArtifact, {
      ...scope,
      title: "A",
      kind: "page",
      html: PAGE("x"),
      expectedRevision: 1,
    });
    await expect(
      call(updateDesignArtifact, {
        ...scope,
        artifactId: "a",
        html: PAGE("y"),
        expectedRevision: created.snapshot.revision - 1,
      }),
    ).rejects.toThrow("LYRE_DESIGN_REVISION_CONFLICT");
    expect((await call(readDesignArtifact, { ...scope, artifactId: "a" })).html).toBe(PAGE("x"));
    await expect(
      call(createDesignArtifact, { ...scope, title: "B", kind: "page", html: PAGE("b"), expectedRevision: 1 }),
    ).rejects.toThrow("LYRE_DESIGN_REVISION_CONFLICT");
  });

  test("undoing a creation removes the design and redo brings it back", async () => {
    const created = await call(createDesignArtifact, {
      ...scope,
      title: "A",
      kind: "page",
      html: PAGE("x"),
      expectedRevision: 1,
    });
    const undone = await call(undoDesignEdit, {
      ...scope,
      artifactId: "a",
      expectedRevision: created.snapshot.revision,
    });
    expect(undone.snapshot.artifacts).toEqual([]);
    expect(undone.snapshot.canRedo).toBe(true);
    expect(undone.snapshot.canUndo).toBe(false);
    const redone = await call(redoDesignEdit, {
      ...scope,
      artifactId: "a",
      expectedRevision: undone.snapshot.revision,
    });
    expect(redone.document.html).toBe(PAGE("x"));
  });

  test("contracts bound titles, kinds, html size and revisions", () => {
    const create = (value: object) =>
      createDesignArtifact.input.safeParse({
        ...scope,
        title: "T",
        kind: "page",
        html: "<p/>",
        expectedRevision: 1,
        ...value,
      }).success;
    expect(create({})).toBe(true);
    expect(create({ title: "" })).toBe(false);
    expect(create({ kind: "spreadsheet" })).toBe(false);
    expect(create({ html: "x".repeat(2_000_001) })).toBe(false);
    expect(create({ expectedRevision: 0 })).toBe(false);
    expect(create({ expectedRevision: 1.5 })).toBe(false);
    expect(create({ extra: 1 })).toBe(false);
    expect(readDesignArtifact.input.safeParse({ ...scope, artifactId: "../x" }).success).toBe(false);
    expect(readDesignArtifact.input.safeParse({ ...scope, artifactId: "Has Space" }).success).toBe(false);
    expect(
      importDesignMarkup.input.safeParse({ ...scope, markup: "", artifactId: null, expectedRevision: 1 })
        .success,
    ).toBe(false);
    expect(
      importDesignMarkup.input.safeParse({ ...scope, markup: "<p/>", artifactId: null, expectedRevision: 1 })
        .success,
    ).toBe(true);
  });

  test("import creates a design from a bare html document", async () => {
    const result = await call(importDesignMarkup, {
      ...scope,
      markup: PAGE("Imported"),
      artifactId: null,
      expectedRevision: 1,
    });
    expect(result.imported).toHaveLength(1);
    expect(result.imported[0].action).toBe("created");
    expect(result.state.snapshot.artifacts).toHaveLength(1);
  });

  test("attachment search lists matching designs and ignores others", async () => {
    await call(createDesignArtifact, {
      ...scope,
      title: "Pricing",
      kind: "page",
      html: PAGE("Pricing"),
      expectedRevision: 1,
    });
    const search = handlers.get("search_design_attachments")!;
    const hit = (await search({ query: "pric", workspaceId: "w" }, host)) as any;
    expect(hit.items.map((item: any) => item.id)).toEqual(["pricing"]);
    expect(hit.items[0]).toMatchObject({ title: "Pricing", resourceType: "design-artifact" });
    const miss = (await search({ query: "zzz", workspaceId: "w" }, host)) as any;
    expect(miss.items).toEqual([]);
  });
});
