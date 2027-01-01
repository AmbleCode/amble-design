import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { getDesignPreset, listDesignPresets } from "../../shared/actions/presets";
import type { DesignPresetStore, DesignPresetSummary } from "../../shared/presets";
import type { DesignActionContext } from "./context";
import { registerPresetActions } from "./presets";

const scope = { projectId: "p", workspaceId: "w" };
let project: string;
let host: PluginHandlerContext;

const summary = (id: string, kind: DesignPresetSummary["kind"] = "skill"): DesignPresetSummary => ({
  id,
  kind,
  name: id,
  summary: `Bundled ${id}`,
  license: "MIT",
  fileCount: 1,
  entry: "SKILL.md",
  creatable: false,
});

function fakeStore(overrides: Partial<DesignPresetStore> = {}) {
  const list = vi.fn(async () => ({
    systems: [summary("sys-a", "system")],
    skills: [summary("house-style"), summary("bundled-skill")],
    templates: [summary("tpl", "template")],
    craft: [summary("typography", "craft")],
    scaffolds: [summary("iphone-frame", "scaffold")],
    nextCursor: "20",
  }));
  const get = vi.fn(async (kind: string, id: string) => ({
    preset: { ...summary(id, kind as never), files: ["SKILL.md"] },
    file: { path: "SKILL.md", mediaType: "text/markdown", content: "bundled" },
  }));
  return { list, get, ...overrides } as DesignPresetStore & {
    list: typeof list;
    get: typeof get;
  };
}

let handlers: Map<string, (input: unknown, context: unknown) => unknown>;
function register(presets: DesignPresetStore) {
  handlers = new Map();
  registerPresetActions(
    { handle: ((c: { name: string }, h: never) => handlers.set(c.name, h)) as never },
    { presets, service: {} as never } as DesignActionContext,
  );
}
const list = async (input: object = {}) =>
  (await handlers.get("list_design_presets")!(
    listDesignPresets.input.parse({ ...scope, ...input }),
    host,
  )) as any;
const get = async (input: object) =>
  (await handlers.get("get_design_preset")!(
    getDesignPreset.input.parse({ ...scope, ...input }),
    host,
  )) as any;

beforeEach(async () => {
  project = await mkdtemp(path.join(tmpdir(), "amble-design-preset-actions-"));
  host = {
    amble: {
      workspaces: {
        ref: () => ({
          refresh: async () => ({
            id: "w",
            projectId: "p",
            archivingAt: null,
            workspaceDirectory: project,
          }),
        }),
      },
    },
  } as unknown as PluginHandlerContext;
  const skills = path.join(project, "design-presets", "skill");
  await mkdir(path.join(skills, "house-style"), { recursive: true });
  await writeFile(
    path.join(skills, "house-style", "SKILL.md"),
    "---\ndescription: Our rules\n---\nUse blue.",
  );
  await writeFile(path.join(skills, "mine.md"), "Only mine");
});
afterEach(async () => {
  await rm(project, { recursive: true, force: true });
});

describe("list_design_presets", () => {
  test("puts the project's own presets first and lets them replace a bundled one", async () => {
    register(fakeStore());
    const page = await list();
    expect(page.skills.map((s: any) => s.id)).toEqual(["house-style", "mine", "bundled-skill"]);
    expect(page.skills[0]).toMatchObject({ category: "This project", license: "project" });
    expect(page.skills[0].summary).toBe("Our rules");
    // The bundled house-style is replaced, not duplicated.
    expect(page.skills.filter((s: any) => s.id === "house-style")).toHaveLength(1);
  });

  test("unfiltered calls keep the three original lists, without craft, scaffolds or a cursor", async () => {
    register(fakeStore());
    const page = await list();
    expect(Object.keys(page).sort()).toEqual(["skills", "systems", "templates"]);
  });

  test("craft and scaffolds appear only when asked for by kind", async () => {
    register(fakeStore());
    expect((await list({ kind: "craft" })).craft.map((c: any) => c.id)).toEqual(["typography"]);
    expect((await list({ kind: "scaffold" })).scaffolds.map((c: any) => c.id)).toEqual([
      "iphone-frame",
    ]);
  });

  test("nextCursor is returned only when one kind is paged with a limit", async () => {
    register(fakeStore());
    expect((await list({ kind: "skill", limit: 2 })).nextCursor).toBe("20");
    expect("nextCursor" in (await list({ kind: "skill" }))).toBe(false);
    expect("nextCursor" in (await list({ limit: 2 }))).toBe(false);
  });

  test("passes the filters to the store and skips project presets on later pages or other categories", async () => {
    const store = fakeStore();
    register(store);
    await list({ query: "x", kind: "skill", category: "Marketing", limit: 5, cursor: "5" });
    expect(store.list).toHaveBeenCalledWith({
      query: "x",
      kind: "skill",
      category: "Marketing",
      limit: 5,
      cursor: "5",
    });
    expect((await list({ kind: "skill", cursor: "5" })).skills.map((s: any) => s.id)).toEqual([
      "house-style",
      "bundled-skill",
    ]);
    expect(
      (await list({ kind: "skill", category: "Marketing" })).skills.map((s: any) => s.id),
    ).toEqual(["house-style", "bundled-skill"]);
    expect(
      (await list({ kind: "skill", category: "This project" })).skills.map((s: any) => s.id),
    ).toEqual(["house-style", "mine", "bundled-skill"]);
  });

  test("a query narrows the project's own presets too", async () => {
    register(fakeStore());
    const page = await list({ kind: "skill", query: "only mine" });
    expect(page.skills.map((s: any) => s.id)).toEqual(["mine", "house-style", "bundled-skill"]);
    const none = await list({ kind: "skill", query: "nothing-like-this" });
    expect(none.skills.map((s: any) => s.id)).toEqual(["house-style", "bundled-skill"]);
  });

  test("a project folder that cannot be read leaves the bundled list alone", async () => {
    register(fakeStore());
    const noFolder = {
      amble: {
        workspaces: {
          ref: () => ({ refresh: async () => ({ id: "w", projectId: "p", archivingAt: null }) }),
        },
      },
    } as unknown as PluginHandlerContext;
    const page = (await handlers.get("list_design_presets")!(
      listDesignPresets.input.parse(scope),
      noFolder,
    )) as any;
    expect(page.skills.map((s: any) => s.id)).toEqual(["house-style", "bundled-skill"]);
  });

  test("the contract bounds limit and rejects unknown kinds and extra keys", () => {
    const parse = (value: object) => listDesignPresets.input.safeParse({ ...scope, ...value });
    expect(parse({ limit: 0 }).success).toBe(false);
    expect(parse({ limit: 201 }).success).toBe(false);
    expect(parse({ limit: 1.5 }).success).toBe(false);
    expect(parse({ kind: "bogus" }).success).toBe(false);
    expect(parse({ extra: true }).success).toBe(false);
    expect(parse({ query: "x".repeat(201) }).success).toBe(false);
    expect(parse({ kind: "craft", limit: 200 }).success).toBe(true);
  });
});

describe("get_design_preset", () => {
  test("a project preset wins over the bundled one and returns its file", async () => {
    const store = fakeStore();
    register(store);
    const own = await get({ kind: "skill", id: "house-style" });
    expect(own.file).toMatchObject({ path: "SKILL.md", mediaType: "text/markdown" });
    expect(own.file.content).toContain("Use blue.");
    expect(own.preset.files).toEqual(["SKILL.md"]);
    expect(store.get).not.toHaveBeenCalled();
  });

  test("falls back to the bundled store and forwards the path", async () => {
    const store = fakeStore();
    register(store);
    const bundled = await get({ kind: "skill", id: "bundled-skill", path: "SKILL.md" });
    expect(bundled.file.content).toBe("bundled");
    expect(store.get).toHaveBeenCalledWith("skill", "bundled-skill", "SKILL.md");
  });

  test("a project preset file that is not listed is refused, not read from the path", async () => {
    register(fakeStore());
    await expect(
      get({ kind: "skill", id: "house-style", path: "../../outside.md" }),
    ).rejects.toThrow("LYRE_DESIGN_PRESET_FILE_NOT_FOUND");
  });

  test("store errors such as an unknown preset pass through", async () => {
    register(
      fakeStore({
        get: async () => {
          throw new Error("LYRE_DESIGN_PRESET_NOT_FOUND: Unknown design preset.");
        },
      }),
    );
    await expect(get({ kind: "skill", id: "nope" })).rejects.toThrow(
      "LYRE_DESIGN_PRESET_NOT_FOUND",
    );
  });
});
