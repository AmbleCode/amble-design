import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { COMMENT_MAX_PER_DESIGN, type CommentTarget } from "../shared/comments";
import { createCommentStore, type CommentStore } from "./comments-store";
import { createDesignService, type DesignScope, type DesignService } from "./design-service";

const scope: DesignScope = { projectId: "project-1", workspaceId: "workspace-1" };
const target: CommentTarget = {
  selector: "main > h1",
  tag: "h1",
  snippet: "Hello",
  point: { x: 0.5, y: 0.5 },
  rect: { left: 0, top: 0, width: 100, height: 20 },
};

function contextFor(workspaceProject = scope.projectId): PluginHandlerContext {
  return {
    paseo: {
      workspaces: {
        ref: (id: string) => ({
          refresh: async () => ({ id, projectId: workspaceProject, archivingAt: null }),
        }),
      },
    },
  } as unknown as PluginHandlerContext;
}

let directory: string;
let service: DesignService;
let store: CommentStore;
let context: PluginHandlerContext;
let tick = 0;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "amble-design-comments-"));
  tick = 0;
  service = createDesignService({
    dataDirectory: directory,
    now: () => 1_700_000_000_000 + tick++,
  });
  store = createCommentStore({
    dataDirectory: directory,
    service,
    now: () => 1_800_000_000_000,
  });
  context = contextFor();
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

async function seed(title = "Launch page") {
  const snapshot = await service.snapshot(scope, context);
  const state = await service.create(scope, context, {
    title,
    kind: "page",
    html: "<h1>Hello</h1>",
    expectedRevision: snapshot.revision,
  });
  return state.document!.artifact;
}

describe("comment store", () => {
  test("starts empty at revision 1 and stores a comment under the plugin data directory", async () => {
    const artifact = await seed();
    expect(await store.list(scope, context, { artifactId: artifact.id })).toEqual({
      artifactId: artifact.id,
      revision: 1,
      comments: [],
    });
    const added = await store.add(scope, context, {
      artifactId: artifact.id,
      text: "Bigger heading",
      target,
      expectedRevision: 1,
    });
    expect(added.revision).toBe(2);
    expect(added.commentId).toBe(added.comments[0].id);
    expect(added.comments[0]).toMatchObject({
      number: 1,
      status: "open",
      author: "person",
      artifactRevision: artifact.revision,
      target,
    });
    const file = path.join(
      directory,
      "project-1",
      "workspace-1",
      "comments",
      `${artifact.id}.json`,
    );
    expect(JSON.parse(await readFile(file, "utf8")).comments).toHaveLength(1);
  });

  test("leaves no temporary files behind", async () => {
    const artifact = await seed();
    for (let revision = 1; revision <= 5; revision += 1) {
      await store.add(scope, context, {
        artifactId: artifact.id,
        text: `note ${revision}`,
        expectedRevision: revision,
      });
    }
    const files = await readdir(path.join(directory, "project-1", "workspace-1", "comments"));
    expect(files).toEqual([`${artifact.id}.json`]);
  });

  test("serializes concurrent writes and reports a conflict for the stale one", async () => {
    const artifact = await seed();
    const results = await Promise.allSettled([
      store.add(scope, context, { artifactId: artifact.id, text: "a", expectedRevision: 1 }),
      store.add(scope, context, { artifactId: artifact.id, text: "b", expectedRevision: 1 }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const failure = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
    expect(String(failure.reason)).toContain("LYRE_DESIGN_COMMENTS_CONFLICT");
    expect((await store.list(scope, context, { artifactId: artifact.id })).comments).toHaveLength(
      1,
    );
  });

  test("edits, resolves with a note, filters by status and deletes", async () => {
    const artifact = await seed();
    const first = await store.add(scope, context, {
      artifactId: artifact.id,
      text: "one",
      expectedRevision: 1,
    });
    const second = await store.add(scope, context, {
      artifactId: artifact.id,
      text: "two",
      author: "agent",
      expectedRevision: first.revision,
    });
    const edited = await store.update(scope, context, {
      artifactId: artifact.id,
      commentId: first.commentId!,
      text: "one, reworded",
      expectedRevision: second.revision,
    });
    const resolved = await store.resolve(scope, context, {
      artifactId: artifact.id,
      commentId: first.commentId!,
      resolution: "Done",
      expectedRevision: edited.revision,
    });
    expect(resolved.comments[0]).toMatchObject({
      text: "one, reworded",
      status: "resolved",
      resolution: "Done",
    });
    const open = await store.list(scope, context, { artifactId: artifact.id, status: "open" });
    expect(open.comments.map((comment) => comment.text)).toEqual(["two"]);
    expect(open.comments[0].author).toBe("agent");
    expect(open.revision).toBe(resolved.revision);
    const removed = await store.remove(scope, context, {
      artifactId: artifact.id,
      commentId: first.commentId!,
      expectedRevision: resolved.revision,
    });
    expect(removed.comments.map((comment) => comment.text)).toEqual(["two"]);
  });

  test("enforces the per-design limit and validates text", async () => {
    const artifact = await seed();
    let revision = 1;
    for (let index = 0; index < COMMENT_MAX_PER_DESIGN; index += 1) {
      revision = (
        await store.add(scope, context, {
          artifactId: artifact.id,
          text: `n${index}`,
          expectedRevision: revision,
        })
      ).revision;
    }
    await expect(
      store.add(scope, context, {
        artifactId: artifact.id,
        text: "one more",
        expectedRevision: revision,
      }),
    ).rejects.toThrow("LYRE_DESIGN_COMMENTS_LIMIT");
    await expect(
      store.add(scope, context, {
        artifactId: artifact.id,
        text: "  ",
        expectedRevision: revision,
      }),
    ).rejects.toThrow("LYRE_DESIGN_COMMENT_INVALID");
  }, 60_000);

  test("rejects an unknown design, a bad id and a wrong project", async () => {
    await seed();
    await expect(store.list(scope, context, { artifactId: "nope" })).rejects.toThrow(
      "LYRE_DESIGN_NOT_FOUND",
    );
    await expect(store.list(scope, context, { artifactId: "../../etc" })).rejects.toThrow();
    await expect(
      store.list(scope, contextFor("another-project"), { artifactId: "launch-page" }),
    ).rejects.toThrow("LYRE_DESIGN_SCOPE_DENIED");
  });

  test("never writes into the design store's files or outside the data directory", async () => {
    const artifact = await seed();
    await store.add(scope, context, { artifactId: artifact.id, text: "x", expectedRevision: 1 });
    const index = JSON.parse(
      await readFile(path.join(directory, "project-1", "workspace-1", "index.json"), "utf8"),
    );
    expect(index.artifacts).toHaveLength(1);
    expect(
      (await stat(path.join(directory, "project-1", "workspace-1", "comments"))).isDirectory(),
    ).toBe(true);
  });

  test("refuses a corrupt file instead of overwriting it", async () => {
    const artifact = await seed();
    await store.add(scope, context, { artifactId: artifact.id, text: "x", expectedRevision: 1 });
    const file = path.join(
      directory,
      "project-1",
      "workspace-1",
      "comments",
      `${artifact.id}.json`,
    );
    await writeFile(file, "{not json", "utf8");
    await expect(store.list(scope, context, { artifactId: artifact.id })).rejects.toThrow(
      "LYRE_DESIGN_COMMENTS_CORRUPT",
    );
    await expect(
      store.add(scope, context, { artifactId: artifact.id, text: "y", expectedRevision: 1 }),
    ).rejects.toThrow("LYRE_DESIGN_COMMENTS_CORRUPT");
    expect(await readFile(file, "utf8")).toBe("{not json");
    await writeFile(file, JSON.stringify({ version: 1, comments: "nope" }), "utf8");
    await expect(store.list(scope, context, { artifactId: artifact.id })).rejects.toThrow(
      "LYRE_DESIGN_COMMENTS_CORRUPT",
    );
  });

  test("a design recreated under the same id starts without the old comments", async () => {
    const first = await seed();
    await store.add(scope, context, { artifactId: first.id, text: "old", expectedRevision: 1 });
    const snapshot = await service.snapshot(scope, context);
    await service.remove(scope, context, {
      artifactId: first.id,
      expectedRevision: snapshot.revision,
    });
    const second = await seed();
    expect(second.id).toBe(first.id);
    expect(await store.list(scope, context, { artifactId: second.id })).toMatchObject({
      revision: 1,
      comments: [],
    });
  });
});
