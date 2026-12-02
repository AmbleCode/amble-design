import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  createWorkspaceDesignSystemStore,
  type WorkspaceDesignSystemStore,
} from "./workspace-design-system";

const scope = { projectId: "project-1", workspaceId: "workspace-1" };
const VALID = `# Example System\n\n${[
  "Theme",
  "Colors",
  "Typography",
  "Layout",
  "Components",
  "Motion",
  "Rules",
]
  .map((name) => `## ${name}\n\nAccent #c96442 on #f5f4ed.\n`)
  .join("\n")}`;

function contextFor(
  projectId = scope.projectId,
  archivingAt: number | null = null,
): PluginHandlerContext {
  return {
    paseo: {
      workspaces: {
        ref: (id: string) => ({ refresh: async () => ({ id, projectId, archivingAt }) }),
      },
    },
  } as unknown as PluginHandlerContext;
}

let dataDirectory: string;
let store: WorkspaceDesignSystemStore;

beforeEach(async () => {
  dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-design-baton-"));
  store = createWorkspaceDesignSystemStore({ dataDirectory, now: () => 1_700_000_000_000 });
});

afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
});

describe("workspace DESIGN.md store", () => {
  test("starts empty with revision 0 and no findings", async () => {
    const state = await store.get(scope, contextFor());
    expect(state).toMatchObject({
      exists: false,
      content: "",
      revision: 0,
      updatedAt: null,
      source: null,
    });
    expect(state.validation.ok).toBe(true);
    expect(state.validation.findings).toEqual([]);
  });

  test("stores under the plugin data directory with revision checks", async () => {
    const saved = await store.set(scope, contextFor(), {
      content: VALID,
      expectedRevision: 0,
      source: { kind: "preset", presetId: "claude", locale: "de" },
    });
    expect(saved).toMatchObject({ exists: true, revision: 1, updatedAt: 1_700_000_000_000 });
    expect(saved.source).toEqual({ kind: "preset", presetId: "claude", locale: "de" });
    expect(saved.content).toBe(VALID);
    const folder = path.join(dataDirectory, "project-1", "workspace-1", "system");
    expect((await readdir(folder)).sort()).toEqual(["DESIGN.md", "meta.json"]);
    expect(await readFile(path.join(folder, "DESIGN.md"), "utf8")).toBe(VALID);

    await expect(
      store.set(scope, contextFor(), { content: VALID, expectedRevision: 0 }),
    ).rejects.toThrow(/LYRE_DESIGN_REVISION_CONFLICT/u);
    const next = await store.set(scope, contextFor(), {
      content: `${VALID}\n`,
      expectedRevision: 1,
    });
    expect(next.revision).toBe(2);
    expect(next.source).toEqual({ kind: "manual" });
    expect((await store.get(scope, contextFor())).revision).toBe(2);
  });

  test("rejects content with errors and leaves the stored file alone", async () => {
    await store.set(scope, contextFor(), { content: VALID, expectedRevision: 0 });
    await expect(
      store.set(scope, contextFor(), {
        content: `${VALID}\n<script>x</script>`,
        expectedRevision: 1,
      }),
    ).rejects.toThrow(/LYRE_DESIGN_MD_INVALID.*content\.active/u);
    expect((await store.get(scope, contextFor())).content).toBe(VALID);
  });

  test("an empty string clears the file and keeps counting revisions", async () => {
    await store.set(scope, contextFor(), { content: VALID, expectedRevision: 0 });
    const cleared = await store.set(scope, contextFor(), { content: "  \n", expectedRevision: 1 });
    expect(cleared).toMatchObject({ exists: false, content: "", revision: 2, source: null });
    expect(await readdir(path.join(dataDirectory, "project-1", "workspace-1", "system"))).toEqual([
      "meta.json",
    ]);
    const again = await store.set(scope, contextFor(), { content: VALID, expectedRevision: 2 });
    expect(again.revision).toBe(3);
  });

  test("keeps workspaces apart and enforces the workspace scope", async () => {
    await store.set(scope, contextFor(), { content: VALID, expectedRevision: 0 });
    const other = { projectId: "project-1", workspaceId: "workspace-2" };
    expect((await store.get(other, contextFor())).exists).toBe(false);
    await expect(store.get(scope, contextFor("another-project"))).rejects.toThrow(
      /LYRE_DESIGN_SCOPE_DENIED/u,
    );
    await expect(store.get(scope, contextFor(scope.projectId, 123))).rejects.toThrow(
      /LYRE_DESIGN_SCOPE_DENIED/u,
    );
    await expect(
      store.get({ projectId: "..", workspaceId: "w" }, contextFor("..")),
    ).rejects.toThrow(/LYRE_DESIGN_SCOPE_DENIED/u);
  });

  test("validate checks given text, or the stored file when omitted", async () => {
    expect((await store.validate(scope, contextFor(), "")).ok).toBe(false);
    await store.set(scope, contextFor(), { content: VALID, expectedRevision: 0 });
    expect((await store.validate(scope, contextFor(), undefined)).summary.sections).toHaveLength(7);
  });

  test("serialises concurrent writes so only one wins a revision", async () => {
    const results = await Promise.allSettled([
      store.set(scope, contextFor(), { content: VALID, expectedRevision: 0 }),
      store.set(scope, contextFor(), { content: `${VALID}\nmore`, expectedRevision: 0 }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
  });
});
