import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { designAgentOperationNames, patchDesignElements } from "../../shared/actions";
import { createDesignService, type DesignService } from "../design-service";
import { registerDirectEditActions } from "./direct-edit";
import type { DesignActionContext } from "./context";

const scope = { projectId: "p", workspaceId: "w" };
const context = {
  paseo: {
    workspaces: {
      ref: (id: string) => ({ refresh: async () => ({ id, projectId: "p", archivingAt: null }) }),
    },
  },
} as unknown as PluginHandlerContext;

const HTML = `<!doctype html><html><head><style>h1{color:#000}</style></head><body>
<h1>Launch</h1><p class="lead">Fast and <em>simple</em></p><a id="go" href="/go">Go</a></body></html>`;

let dataDirectory: string;
let service: DesignService;
type PatchedState = ReturnType<typeof patchDesignElements.output.parse> & {
  document: NonNullable<ReturnType<typeof patchDesignElements.output.parse>["document"]>;
};
let call: (input: unknown) => Promise<PatchedState>;

beforeEach(async () => {
  dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-design-edit-"));
  service = createDesignService({ dataDirectory, now: () => 1_700_000_000_000 });
  const handlers = new Map<string, (input: unknown, context: unknown) => unknown>();
  registerDirectEditActions(
    {
      handle: ((
        contract: { name: string },
        handler: (input: unknown, context: unknown) => unknown,
      ) => handlers.set(contract.name, handler)) as never,
    },
    { service } as DesignActionContext,
  );
  const handler = handlers.get("patch_design_elements")!;
  call = async (input) => {
    // Handlers receive input the host has already validated against the contract.
    return handler(patchDesignElements.input.parse(input), context) as PatchedState;
  };
});

afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
});

async function seed() {
  const created = await service.create(scope, context, {
    title: "Launch",
    kind: "page",
    html: HTML,
    expectedRevision: 1,
  });
  return { id: created.document!.artifact.id, revision: created.snapshot.revision };
}

describe("patch_design_elements", () => {
  test("is advertised to agents and bounded", () => {
    expect(designAgentOperationNames).toContain("patch_design_elements");
    expect("agent" in patchDesignElements && patchDesignElements.agent).toBeTruthy();
    const base = { ...scope, artifactId: "launch", expectedRevision: 1 };
    const edit = { op: "text", selector: "body > h1", tag: "h1", text: "x" };
    expect(patchDesignElements.input.safeParse({ ...base, edits: [edit] }).success).toBe(true);
    expect(patchDesignElements.input.safeParse({ ...base, edits: [] }).success).toBe(false);
    expect(
      patchDesignElements.input.safeParse({ ...base, edits: [{ ...edit, extra: 1 }] }).success,
    ).toBe(false);
    expect(
      patchDesignElements.input.safeParse({ ...base, edits: [edit], expectedRevision: 0 }).success,
    ).toBe(false);
    expect(
      patchDesignElements.input.safeParse({
        ...base,
        edits: Array.from({ length: 21 }, () => edit),
      }).success,
    ).toBe(false);
    expect(
      patchDesignElements.input.safeParse({ ...base, edits: [{ ...edit, op: "script" }] }).success,
    ).toBe(false);
  });

  test("one batch is one revision in the shared history, and undo restores the source", async () => {
    const { id, revision } = await seed();
    const state = await call({
      ...scope,
      artifactId: id,
      expectedRevision: revision,
      edits: [
        { op: "text", selector: "body > h1", tag: "h1", from: "Launch", text: "Launch day" },
        { op: "style", selector: "body > h1", tag: "h1", set: { color: "#2563eb" } },
        { op: "attribute", selector: "#go", tag: "a", name: "href", value: "https://example.com" },
      ],
    });
    expect(state.document.artifact.revision).toBe(2);
    expect(state.document.html).toContain('<h1 style="color: #2563eb">Launch day</h1>');
    expect(state.document.html).toContain('<a id="go" href="https://example.com">Go</a>');
    // The rest of the document is untouched, byte for byte.
    expect(state.document.html).toContain('<p class="lead">Fast and <em>simple</em></p>');
    const undone = await service.undo(scope, context, {
      artifactId: id,
      expectedRevision: state.snapshot.revision,
    });
    expect(undone.document?.html).toBe(HTML);
  });

  test("a stale expectedRevision conflicts and changes nothing", async () => {
    const { id, revision } = await seed();
    await expect(
      call({
        ...scope,
        artifactId: id,
        expectedRevision: revision + 5,
        edits: [{ op: "text", selector: "body > h1", tag: "h1", text: "x" }],
      }),
    ).rejects.toThrow();
    expect((await service.read(scope, context, id)).html).toBe(HTML);
  });

  test("a refused edit applies none of the batch and writes no revision", async () => {
    const { id, revision } = await seed();
    await expect(
      call({
        ...scope,
        artifactId: id,
        expectedRevision: revision,
        edits: [
          { op: "text", selector: "body > h1", tag: "h1", text: "Changed" },
          { op: "text", selector: "body > p", tag: "p", text: "has an <em> child" },
        ],
      }),
    ).rejects.toThrow(/LYRE_DESIGN_EDIT_INVALID.*edit 2/u);
    const after = await service.read(scope, context, id);
    expect(after.html).toBe(HTML);
    expect(after.artifact.revision).toBe(1);
  });

  test("unknown designs and unsafe values fail clearly", async () => {
    const { id, revision } = await seed();
    await expect(
      call({
        ...scope,
        artifactId: "nope",
        expectedRevision: revision,
        edits: [{ op: "remove", selector: "body > h1", tag: "h1" }],
      }),
    ).rejects.toThrow();
    await expect(
      call({
        ...scope,
        artifactId: id,
        expectedRevision: revision,
        edits: [
          {
            op: "style",
            selector: "body > h1",
            tag: "h1",
            set: { color: "red; background: url(x)" },
          },
        ],
      }),
    ).rejects.toThrow(/LYRE_DESIGN_EDIT_INVALID/u);
    await expect(
      call({
        ...scope,
        artifactId: id,
        expectedRevision: revision,
        edits: [
          {
            op: "attribute",
            selector: "#go",
            tag: "a",
            name: "href",
            value: "javascript:alert(1)",
          },
        ],
      }),
    ).rejects.toThrow(/LYRE_DESIGN_EDIT_INVALID/u);
  });
});
