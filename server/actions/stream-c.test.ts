import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  designAgentOperationNames,
  duplicateDesignArtifact,
  getDesignSlideNotes,
  listDesignRevisions,
  readDesignRevision,
  reorderDesignArtifacts,
  restoreDesignRevision,
  setDesignSlideNotes,
  streamCOperationNames,
} from "../../shared/actions";
import { parseDeck } from "../../shared/deck";
import { designTemplate } from "../../shared/templates";
import { createDesignService } from "../design-service";
import { registerStreamCActions } from "./stream-c";

const scope = { projectId: "project-1", workspaceId: "workspace-1" };
const context = {
  paseo: {
    workspaces: {
      ref: (id: string) => ({
        refresh: async () => ({ id, projectId: "project-1", archivingAt: null }),
      }),
    },
  },
} as unknown as PluginHandlerContext;

type Handler = (input: unknown, context: PluginHandlerContext) => Promise<unknown>;

let dataDirectory: string;
let handlers: Map<string, Handler>;
let service: ReturnType<typeof createDesignService>;

async function call<Input, Output>(
  contract: {
    name: string;
    input: { parse(value: unknown): Input };
    output: { parse(value: unknown): Output };
  },
  input: Record<string, unknown>,
): Promise<Output> {
  const handler = handlers.get(contract.name);
  if (!handler) throw new Error(`no handler for ${contract.name}`);
  const parsed = contract.input.parse({ ...scope, ...input });
  return contract.output.parse(await handler(parsed, context));
}

beforeEach(() => {
  return mkdtemp(path.join(tmpdir(), "amble-design-c-")).then((directory) => {
    dataDirectory = directory;
    service = createDesignService({ dataDirectory });
    handlers = new Map();
    registerStreamCActions(
      {
        handle: ((contract: { name: string }, handler: Handler) =>
          handlers.set(contract.name, handler)) as never,
      },
      { service, presets: {} as never },
    );
    return undefined;
  });
});

afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
});

describe("stream C RPC contracts", () => {
  test("every operation is agent-visible and has a handler", () => {
    expect([...streamCOperationNames].sort()).toEqual([...handlers.keys()].sort());
    for (const name of streamCOperationNames) expect(designAgentOperationNames).toContain(name);
    expect(streamCOperationNames).toEqual([
      "list_design_revisions",
      "read_design_revision",
      "restore_design_revision",
      "duplicate_design_artifact",
      "reorder_design_artifacts",
      "get_design_slide_notes",
      "set_design_slide_notes",
    ]);
  });

  test("inputs reject unknown keys, bad revisions and empty orders", () => {
    const base = { ...scope, artifactId: "a" };
    expect(() => listDesignRevisions.input.parse({ ...base, extra: 1 })).toThrow();
    expect(() => readDesignRevision.input.parse({ ...base, revision: 0 })).toThrow();
    expect(() => restoreDesignRevision.input.parse({ ...base, revision: 1 })).toThrow();
    expect(() =>
      restoreDesignRevision.input.parse({ ...base, revision: 1, expectedRevision: 1 }),
    ).not.toThrow();
    expect(() =>
      reorderDesignArtifacts.input.parse({ ...scope, artifactIds: [], expectedRevision: 1 }),
    ).toThrow();
    expect(() =>
      reorderDesignArtifacts.input.parse({
        ...scope,
        artifactIds: ["Not Valid"],
        expectedRevision: 1,
      }),
    ).toThrow();
    expect(() =>
      duplicateDesignArtifact.input.parse({ ...base, expectedRevision: 1 }),
    ).not.toThrow();
    expect(() =>
      setDesignSlideNotes.input.parse({ ...base, slide: -1, notes: "", expectedRevision: 1 }),
    ).toThrow();
    expect(() =>
      setDesignSlideNotes.input.parse({
        ...base,
        slide: 0,
        notes: "x".repeat(9000),
        expectedRevision: 1,
      }),
    ).toThrow();
  });
});

describe("stream C handlers", () => {
  test("list, read and restore a revision round trip through the schemas", async () => {
    const created = await service.create(scope, context, {
      title: "Page",
      kind: "page",
      html: "<h1>One</h1>",
      expectedRevision: 1,
    });
    await service.update(scope, context, {
      artifactId: "page",
      html: "<h1>Two</h1>",
      expectedRevision: created.snapshot.revision,
    });
    const listed = await call(listDesignRevisions, { artifactId: "page" });
    expect(listed.revisions.map((item) => item.revision)).toEqual([2, 1]);
    const read = await call(readDesignRevision, { artifactId: "page", revision: 1 });
    expect(read.html).toBe("<h1>One</h1>");
    const restored = await call(restoreDesignRevision, {
      artifactId: "page",
      revision: 1,
      expectedRevision: listed.snapshotRevision,
    });
    expect(restored.document?.html).toBe("<h1>One</h1>");
    expect(restored.document?.artifact.revision).toBe(3);
  });

  test("duplicate and reorder return states the schema accepts, including the new order field", async () => {
    await service.create(scope, context, {
      title: "A",
      kind: "page",
      html: "<p>a</p>",
      expectedRevision: 1,
    });
    const second = await service.create(scope, context, {
      title: "B",
      kind: "deck",
      html: "<p>b</p>",
      expectedRevision: 2,
    });
    const reordered = await call(reorderDesignArtifacts, {
      artifactIds: ["a", "b"],
      expectedRevision: second.snapshot.revision,
    });
    expect(reordered.snapshot.artifacts.map((artifact) => artifact.order)).toEqual([0, 1]);
    const copy = await call(duplicateDesignArtifact, {
      artifactId: "b",
      expectedRevision: reordered.snapshot.revision,
    });
    expect(copy.document?.artifact).toMatchObject({ id: "b-copy", kind: "deck", order: 2 });
  });

  test("deck notes are listed and set as a new revision with only the notes changed", async () => {
    const html = designTemplate("deck").html;
    const created = await service.create(scope, context, {
      title: "Deck",
      kind: "deck",
      html,
      expectedRevision: 1,
    });
    const before = await call(getDesignSlideNotes, { artifactId: "deck" });
    expect(before.slides.length).toBeGreaterThan(2);
    expect(before.slides.every((slide) => slide.notes === "")).toBe(true);

    const updated = await call(setDesignSlideNotes, {
      artifactId: "deck",
      slide: 1,
      notes: "Pause here.\nAsk for questions.",
      expectedRevision: created.snapshot.revision,
    });
    expect(updated.document?.artifact.revision).toBe(2);
    const after = await call(getDesignSlideNotes, { artifactId: "deck" });
    expect(after.revision).toBe(2);
    expect(after.slides[1]!.notes).toBe("Pause here.\nAsk for questions.");
    expect(parseDeck(updated.document!.html).slides).toHaveLength(before.slides.length);
    expect(updated.document!.html.replace(/ data-notes="[^"]*"/u, "")).toBe(html);
  });

  test("set notes fails with a diagnostic code for a missing slide and a stale revision", async () => {
    const created = await service.create(scope, context, {
      title: "Deck",
      kind: "deck",
      html: designTemplate("deck").html,
      expectedRevision: 1,
    });
    await expect(
      call(setDesignSlideNotes, {
        artifactId: "deck",
        slide: 50,
        notes: "x",
        expectedRevision: created.snapshot.revision,
      }),
    ).rejects.toThrow(/LYRE_DESIGN_SLIDE_NOT_FOUND/u);
    await expect(
      call(setDesignSlideNotes, { artifactId: "deck", slide: 0, notes: "x", expectedRevision: 1 }),
    ).rejects.toThrow(/LYRE_DESIGN_REVISION_CONFLICT/u);
  });
});
