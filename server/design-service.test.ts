import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  DESIGN_MAX_DOCUMENT_BYTES,
  DESIGN_RETAINED_REVISIONS,
  sortDesignArtifacts,
} from "../shared/design";
import { createDesignService, type DesignScope, type DesignService } from "./design-service";

const scope: DesignScope = { projectId: "project-1", workspaceId: "workspace-1" };
const html = "<!doctype html><html><body><h1>First</h1></body></html>";
const nextHtml = "<!doctype html><html><body><h1>Second</h1></body></html>";

function contextFor(
  projectId = scope.projectId,
  workspaceId = scope.workspaceId,
  archivingAt: number | null = null,
): PluginHandlerContext {
  return {
    paseo: {
      workspaces: {
        ref: (id: string) => ({
          refresh: async () => ({ id, projectId, archivingAt }),
        }),
      },
    },
  } as unknown as PluginHandlerContext;
}

let dataDirectory: string;
let service: DesignService;
let context: PluginHandlerContext;

beforeEach(async () => {
  dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-design-"));
  service = createDesignService({ dataDirectory, now: () => 1_700_000_000_000 });
  context = contextFor();
});

afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
});

async function seed() {
  const created = await service.create(scope, context, {
    title: "Launch page",
    kind: "page",
    html,
    expectedRevision: 1,
  });
  return created.document!.artifact;
}

describe("design service", () => {
  test("starts empty and reports the shared snapshot revision", async () => {
    const snapshot = await service.snapshot(scope, context);
    expect(snapshot).toEqual({ revision: 1, artifacts: [], canUndo: false, canRedo: false });
  });

  test("creates, stores and reads one artifact", async () => {
    const created = await seed();
    expect(created).toMatchObject({
      id: "launch-page",
      title: "Launch page",
      kind: "page",
      revision: 1,
    });
    expect(created.bytes).toBe(new TextEncoder().encode(html).byteLength);

    const read = await service.read(scope, context, "launch-page");
    expect(read.html).toBe(html);

    const snapshot = await service.snapshot(scope, context);
    expect(snapshot.revision).toBe(2);
    expect(snapshot.artifacts.map((artifact) => artifact.id)).toEqual(["launch-page"]);
  });

  test("updates bump the artifact revision and share undo history with the panel", async () => {
    await seed();
    const updated = await service.update(scope, context, {
      artifactId: "launch-page",
      html: nextHtml,
      expectedRevision: 2,
    });
    expect(updated.document?.artifact.revision).toBe(2);
    expect(updated.document?.html).toBe(nextHtml);
    expect(updated.snapshot.canUndo).toBe(true);
    expect(updated.snapshot.canRedo).toBe(false);

    const undone = await service.undo(scope, context, {
      artifactId: "launch-page",
      expectedRevision: 3,
    });
    expect(undone.document?.artifact.revision).toBe(1);
    expect(undone.document?.html).toBe(html);
    expect(undone.snapshot.canRedo).toBe(true);

    const redone = await service.redo(scope, context, {
      artifactId: "launch-page",
      expectedRevision: 4,
    });
    expect(redone.document?.html).toBe(nextHtml);
  });

  test("rejects a stale snapshot revision", async () => {
    await seed();
    await expect(
      service.update(scope, context, {
        artifactId: "launch-page",
        html: nextHtml,
        expectedRevision: 1,
      }),
    ).rejects.toThrow(/LYRE_DESIGN_REVISION_CONFLICT/u);
  });

  test("denies a workspace that is outside the project or archiving", async () => {
    await expect(
      service.create(scope, contextFor("other-project"), {
        title: "Nope",
        kind: "page",
        html,
        expectedRevision: 1,
      }),
    ).rejects.toThrow(/LYRE_DESIGN_SCOPE_DENIED/u);

    await expect(
      service.snapshot(scope, contextFor(scope.projectId, scope.workspaceId, 123)),
    ).rejects.toThrow(/LYRE_DESIGN_SCOPE_DENIED/u);
  });

  test("delete removes the design and undo restores it", async () => {
    await seed();
    const removed = await service.remove(scope, context, {
      artifactId: "launch-page",
      expectedRevision: 2,
    });
    expect(removed.snapshot.artifacts).toEqual([]);
    expect(removed.document).toBeNull();

    const restored = await service.undo(scope, context, {
      artifactId: "launch-page",
      expectedRevision: 3,
    });
    expect(restored.snapshot.artifacts.map((artifact) => artifact.id)).toEqual(["launch-page"]);
    expect(restored.document?.html).toBe(html);
  });

  test("rename changes the title without a new document revision", async () => {
    await seed();
    const renamed = await service.rename(scope, context, {
      artifactId: "launch-page",
      title: "Launch page v2",
      expectedRevision: 2,
    });
    expect(renamed.document?.artifact).toMatchObject({
      id: "launch-page",
      title: "Launch page v2",
      revision: 1,
    });
  });

  test("rejects blank titles and oversized documents", async () => {
    await expect(
      service.create(scope, context, {
        title: "   ",
        kind: "page",
        html,
        expectedRevision: 1,
      }),
    ).rejects.toThrow(/LYRE_DESIGN_TITLE_INVALID/u);

    await expect(
      service.create(scope, context, {
        title: "Huge",
        kind: "page",
        html: "x".repeat(DESIGN_MAX_DOCUMENT_BYTES + 1),
        expectedRevision: 1,
      }),
    ).rejects.toThrow(/LYRE_DESIGN_DOCUMENT_TOO_LARGE/u);
  });

  test("reports nothing to undo before the first change", async () => {
    await expect(
      service.undo(scope, context, { artifactId: null, expectedRevision: 1 }),
    ).rejects.toThrow(/LYRE_DESIGN_NOTHING_TO_UNDO/u);
  });

  test("undo can take back the first creation and redo restores it", async () => {
    await seed();
    const undone = await service.undo(scope, context, {
      artifactId: "launch-page",
      expectedRevision: 2,
    });
    expect(undone.snapshot.artifacts).toEqual([]);
    expect(undone.document).toBeNull();

    const redone = await service.redo(scope, context, {
      artifactId: "launch-page",
      expectedRevision: 3,
    });
    expect(redone.document?.html).toBe(html);
  });

  test("keeps stored designs across service instances", async () => {
    await seed();
    const reopened = createDesignService({ dataDirectory });
    const snapshot = await reopened.snapshot(scope, context);
    expect(snapshot.artifacts.map((artifact) => artifact.id)).toEqual(["launch-page"]);
    expect((await reopened.read(scope, context, "launch-page")).html).toBe(html);
  });

  test("imports artifact markup as new designs and infers the kind", async () => {
    const result = await service.importMarkup(scope, context, {
      markup: [
        "Launch assets",
        '<artifact identifier="hero" type="text/html" title="Hero page"><h1>Hero</h1></artifact>',
        '<artifact identifier="q3" type="text/html" title="Q3 slide deck"><h1>Q3</h1></artifact>',
        "end",
      ].join("\n"),
      artifactId: null,
      expectedRevision: 1,
    });
    expect(result.imported.map((entry) => entry.action)).toEqual(["created", "created"]);
    expect(result.imported.map((entry) => entry.artifactId)).toEqual([
      "hero-page",
      "q3-slide-deck",
    ]);
    expect(result.text).toContain("Launch assets");
    expect(result.text).toContain("end");
    expect(result.state.snapshot.revision).toBe(2);
    expect(result.state.snapshot.artifacts).toHaveLength(2);
    expect(
      result.state.snapshot.artifacts.find((entry) => entry.id === "q3-slide-deck")?.kind,
    ).toBe("deck");
    expect(result.state.document?.artifact.id).toBe("q3-slide-deck");
  });

  test("importing one block into an existing artifact updates it", async () => {
    await seed();
    const result = await service.importMarkup(scope, context, {
      markup:
        '<artifact identifier="x" type="text/html" title="Ignored"><h1>Replaced</h1></artifact>',
      artifactId: "launch-page",
      expectedRevision: 2,
    });
    expect(result.imported).toEqual([
      { artifactId: "launch-page", title: "Launch page", action: "updated" },
    ]);
    expect(result.state.document?.artifact.revision).toBe(2);
    expect(result.state.document?.html).toContain("Replaced");
  });

  test("imports one bare HTML document when there are no artifact tags", async () => {
    const result = await service.importMarkup(scope, context, {
      markup: "<!doctype html><html><body><h1>Bare</h1></body></html>",
      artifactId: null,
      expectedRevision: 1,
    });
    expect(result.imported).toHaveLength(1);
    expect(result.state.document?.html).toContain("Bare");
  });

  test("rejects markup with no artifact block or document", async () => {
    await expect(
      service.importMarkup(scope, context, {
        markup: "just prose, no design",
        artifactId: null,
        expectedRevision: 1,
      }),
    ).rejects.toThrow(/LYRE_DESIGN_MARKUP_EMPTY/u);
  });
});

describe("revisions", () => {
  let tick = 0;
  let clocked: DesignService;

  beforeEach(() => {
    tick = 1_700_000_000_000;
    clocked = createDesignService({ dataDirectory, now: () => (tick += 1000) });
  });

  async function seedClocked() {
    const created = await clocked.create(scope, context, {
      title: "Launch page",
      kind: "page",
      html,
      expectedRevision: 1,
    });
    return created.document!.artifact;
  }

  async function edit(content: string, expectedRevision: number) {
    return clocked.update(scope, context, {
      artifactId: "launch-page",
      html: content,
      expectedRevision,
    });
  }

  test("lists stored revisions newest first with time, size and origin", async () => {
    await seedClocked();
    await edit(nextHtml, 2);
    const list = await clocked.listRevisions(scope, context, "launch-page");
    expect(list.currentRevision).toBe(2);
    expect(list.snapshotRevision).toBe(3);
    expect(list.retained).toBe(DESIGN_RETAINED_REVISIONS);
    expect(list.revisions.map((item) => item.revision)).toEqual([2, 1]);
    expect(list.revisions[0]).toMatchObject({
      current: true,
      source: "edit",
      bytes: nextHtml.length,
    });
    expect(list.revisions[1]).toMatchObject({ current: false, source: "create" });
    expect(list.revisions[0]!.at).toBeGreaterThan(list.revisions[1]!.at);
  });

  test("reads one earlier revision read-only", async () => {
    await seedClocked();
    await edit(nextHtml, 2);
    const old = await clocked.readRevision(scope, context, "launch-page", 1);
    expect(old.html).toBe(html);
    expect(old.info).toMatchObject({ revision: 1, current: false });
    await expect(clocked.readRevision(scope, context, "launch-page", 9)).rejects.toThrow(
      /LYRE_DESIGN_REVISION_UNAVAILABLE/u,
    );
    await expect(clocked.listRevisions(scope, context, "missing")).rejects.toThrow(
      /LYRE_DESIGN_ARTIFACT_NOT_FOUND/u,
    );
  });

  test("restore adds a new revision, keeps every older one and can be undone", async () => {
    await seedClocked();
    await edit(nextHtml, 2);
    const restored = await clocked.restoreRevision(scope, context, {
      artifactId: "launch-page",
      revision: 1,
      expectedRevision: 3,
    });
    expect(restored.document?.artifact.revision).toBe(3);
    expect(restored.document?.html).toBe(html);
    expect(restored.snapshot.canUndo).toBe(true);

    const list = await clocked.listRevisions(scope, context, "launch-page");
    expect(list.revisions.map((item) => item.revision)).toEqual([3, 2, 1]);
    expect(list.revisions[0]).toMatchObject({ source: "restore", from: 1, current: true });
    expect((await clocked.readRevision(scope, context, "launch-page", 2)).html).toBe(nextHtml);

    const undone = await clocked.undo(scope, context, {
      artifactId: "launch-page",
      expectedRevision: restored.snapshot.revision,
    });
    expect(undone.document?.html).toBe(nextHtml);
  });

  test("restore refuses the current revision, a missing one and a stale snapshot", async () => {
    await seedClocked();
    await edit(nextHtml, 2);
    const base = { artifactId: "launch-page", expectedRevision: 3 };
    await expect(clocked.restoreRevision(scope, context, { ...base, revision: 2 })).rejects.toThrow(
      /LYRE_DESIGN_REVISION_IS_CURRENT/u,
    );
    await expect(clocked.restoreRevision(scope, context, { ...base, revision: 7 })).rejects.toThrow(
      /LYRE_DESIGN_REVISION_UNAVAILABLE/u,
    );
    await expect(
      clocked.restoreRevision(scope, context, { ...base, revision: 1, expectedRevision: 2 }),
    ).rejects.toThrow(/LYRE_DESIGN_REVISION_CONFLICT/u);
  });

  test("keeps the retained-revisions cap and prunes the notes with the files", async () => {
    await seedClocked();
    let expected = 2;
    for (let round = 0; round < DESIGN_RETAINED_REVISIONS + 5; round += 1) {
      const result = await edit(`<p>round ${round}</p>`, expected);
      expected = result.snapshot.revision;
    }
    const list = await clocked.listRevisions(scope, context, "launch-page");
    expect(list.revisions).toHaveLength(DESIGN_RETAINED_REVISIONS);
    expect(list.revisions[0]!.current).toBe(true);
    await expect(clocked.readRevision(scope, context, "launch-page", 1)).rejects.toThrow(
      /LYRE_DESIGN_REVISION_UNAVAILABLE/u,
    );
    const folder = path.join(dataDirectory, "project-1", "workspace-1", "artifacts", "launch-page");
    const notes = JSON.parse(await readFile(path.join(folder, "revisions.json"), "utf8")) as Record<
      string,
      unknown
    >;
    expect(Object.keys(notes)).toHaveLength(DESIGN_RETAINED_REVISIONS);
    expect((await readdir(folder)).filter((name) => name.endsWith(".html"))).toHaveLength(
      DESIGN_RETAINED_REVISIONS,
    );
  });

  test("stores written before revision notes existed still list, using file times", async () => {
    await seedClocked();
    await edit(nextHtml, 2);
    const folder = path.join(dataDirectory, "project-1", "workspace-1", "artifacts", "launch-page");
    await rm(path.join(folder, "revisions.json"));
    const list = await clocked.listRevisions(scope, context, "launch-page");
    expect(list.revisions.map((item) => item.revision)).toEqual([2, 1]);
    expect(list.revisions.every((item) => item.at > 0 && item.source === undefined)).toBe(true);
    await writeFile(path.join(folder, "revisions.json"), "{ not json");
    expect((await clocked.listRevisions(scope, context, "launch-page")).revisions).toHaveLength(2);
  });

  test("imports record their origin", async () => {
    const result = await clocked.importMarkup(scope, context, {
      markup: "<!doctype html><html><body><h1>Bare</h1></body></html>",
      artifactId: null,
      expectedRevision: 1,
    });
    const id = result.imported[0]!.artifactId;
    expect((await clocked.listRevisions(scope, context, id)).revisions[0]!.source).toBe("import");
  });
});

describe("duplicate and reorder", () => {
  let tick = 0;
  let clocked: DesignService;

  beforeEach(() => {
    tick = 1_700_000_000_000;
    clocked = createDesignService({ dataDirectory, now: () => (tick += 1000) });
  });

  async function make(title: string, expectedRevision: number) {
    return clocked.create(scope, context, {
      title,
      kind: "page",
      html: `<h1>${title}</h1>`,
      expectedRevision,
    });
  }

  async function three() {
    await make("Alpha", 1);
    await make("Beta", 2);
    const last = await make("Gamma", 3);
    return last.snapshot.revision;
  }

  test("duplicate copies the current html into a new design at revision 1", async () => {
    await make("Alpha", 1);
    await clocked.update(scope, context, {
      artifactId: "alpha",
      html: "<h1>Alpha v2</h1>",
      expectedRevision: 2,
    });
    const copy = await clocked.duplicate(scope, context, {
      artifactId: "alpha",
      expectedRevision: 3,
    });
    expect(copy.document?.artifact).toMatchObject({
      id: "alpha-copy",
      title: "Alpha copy",
      kind: "page",
      revision: 1,
    });
    expect(copy.document?.html).toBe("<h1>Alpha v2</h1>");
    expect(copy.snapshot.artifacts).toHaveLength(2);
    const original = await clocked.read(scope, context, "alpha");
    expect(original.artifact.revision).toBe(2);
    const second = await clocked.duplicate(scope, context, {
      artifactId: "alpha",
      title: "Variant",
      expectedRevision: copy.snapshot.revision,
    });
    expect(second.document?.artifact.title).toBe("Variant");
  });

  test("duplicate shortens a title at the limit and honours expectedRevision", async () => {
    const long = "x".repeat(120);
    const id = long.slice(0, 48);
    await make(long, 1);
    const copy = await clocked.duplicate(scope, context, { artifactId: id, expectedRevision: 2 });
    expect(copy.document!.artifact.title.length).toBeLessThanOrEqual(120);
    expect(copy.document!.artifact.title.endsWith(" copy")).toBe(true);
    await expect(
      clocked.duplicate(scope, context, { artifactId: id, expectedRevision: 2 }),
    ).rejects.toThrow(/LYRE_DESIGN_REVISION_CONFLICT/u);
    await expect(
      clocked.duplicate(scope, context, {
        artifactId: "missing",
        expectedRevision: copy.snapshot.revision,
      }),
    ).rejects.toThrow(/LYRE_DESIGN_ARTIFACT_NOT_FOUND/u);
  });

  test("a store with no order keeps sorting newest first", async () => {
    const revision = await three();
    const snapshot = await clocked.snapshot(scope, context);
    expect(snapshot.revision).toBe(revision);
    expect(snapshot.artifacts.map((artifact) => artifact.id)).toEqual(["gamma", "beta", "alpha"]);
    expect(snapshot.artifacts.every((artifact) => artifact.order === undefined)).toBe(true);
  });

  test("reads an index written before order existed", async () => {
    const folder = path.join(dataDirectory, "project-1", "workspace-1");
    const legacy = {
      version: 1,
      revision: 3,
      artifacts: [
        {
          id: "old",
          title: "Old",
          kind: "page",
          revision: 1,
          bytes: 4,
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: "new",
          title: "New",
          kind: "deck",
          revision: 1,
          bytes: 4,
          createdAt: 2,
          updatedAt: 2,
        },
      ],
      history: { cursor: 0, states: [[]] },
    };
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, "index.json"), JSON.stringify(legacy));
    const snapshot = await clocked.snapshot(scope, context);
    expect(snapshot.artifacts.map((artifact) => artifact.id)).toEqual(["new", "old"]);
  });

  test("reorder stores an explicit order, lists unlisted designs after, and undo reverts it", async () => {
    const revision = await three();
    const reordered = await clocked.reorder(scope, context, {
      artifactIds: ["alpha", "gamma"],
      expectedRevision: revision,
    });
    expect(reordered.document).toBeNull();
    expect(reordered.snapshot.artifacts.map((artifact) => [artifact.id, artifact.order])).toEqual([
      ["alpha", 0],
      ["gamma", 1],
      ["beta", 2],
    ]);
    const undone = await clocked.undo(scope, context, {
      artifactId: null,
      expectedRevision: reordered.snapshot.revision,
    });
    expect(undone.snapshot.artifacts.map((artifact) => artifact.id)).toEqual([
      "gamma",
      "beta",
      "alpha",
    ]);
  });

  test("editing a hand-ordered design does not move it, and a new design appears first", async () => {
    const revision = await three();
    const reordered = await clocked.reorder(scope, context, {
      artifactIds: ["alpha", "beta", "gamma"],
      expectedRevision: revision,
    });
    const edited = await clocked.update(scope, context, {
      artifactId: "gamma",
      html: "<h1>Gamma again</h1>",
      expectedRevision: reordered.snapshot.revision,
    });
    expect(edited.snapshot.artifacts.map((artifact) => artifact.id)).toEqual([
      "alpha",
      "beta",
      "gamma",
    ]);
    const fresh = await make("Delta", edited.snapshot.revision);
    expect(fresh.snapshot.artifacts.map((artifact) => artifact.id)).toEqual([
      "delta",
      "alpha",
      "beta",
      "gamma",
    ]);
    expect(sortDesignArtifacts(fresh.snapshot.artifacts)).toEqual(fresh.snapshot.artifacts);
  });

  test("a reorder that changes nothing keeps the snapshot revision", async () => {
    const revision = await three();
    const first = await clocked.reorder(scope, context, {
      artifactIds: ["gamma", "beta", "alpha"],
      expectedRevision: revision,
    });
    const again = await clocked.reorder(scope, context, {
      artifactIds: ["gamma", "beta", "alpha"],
      expectedRevision: first.snapshot.revision,
    });
    expect(again.snapshot.revision).toBe(first.snapshot.revision);
  });

  test("reorder validates ids and the snapshot revision", async () => {
    const revision = await three();
    await expect(
      clocked.reorder(scope, context, {
        artifactIds: ["alpha", "alpha"],
        expectedRevision: revision,
      }),
    ).rejects.toThrow(/LYRE_DESIGN_ORDER_INVALID/u);
    await expect(
      clocked.reorder(scope, context, { artifactIds: ["nope"], expectedRevision: revision }),
    ).rejects.toThrow(/LYRE_DESIGN_ARTIFACT_NOT_FOUND/u);
    await expect(
      clocked.reorder(scope, context, { artifactIds: ["alpha"], expectedRevision: revision - 1 }),
    ).rejects.toThrow(/LYRE_DESIGN_REVISION_CONFLICT/u);
  });

  test("a copy of a hand-ordered design sits right after the original", async () => {
    const revision = await three();
    const reordered = await clocked.reorder(scope, context, {
      artifactIds: ["alpha", "beta", "gamma"],
      expectedRevision: revision,
    });
    const copy = await clocked.duplicate(scope, context, {
      artifactId: "alpha",
      expectedRevision: reordered.snapshot.revision,
    });
    expect(copy.snapshot.artifacts.map((artifact) => artifact.id)).toEqual([
      "alpha",
      "alpha-copy",
      "beta",
      "gamma",
    ]);
    expect(copy.document?.artifact.order).toBe(1);
  });
});
