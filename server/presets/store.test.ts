import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { createFilePresetStore, presetDirectoryCandidates } from "./store";

const store = createFilePresetStore();

describe("file preset store", () => {
  test("lists the three original kinds without a query, as before", async () => {
    const page = await store.list();
    expect(page.systems.length).toBe(152);
    expect(page.skills.length).toBeGreaterThan(20);
    expect(page.templates.length).toBe(145);
    expect(page.nextCursor).toBeNull();
    for (const id of ["claude", "linear-app", "stripe", "vercel", "notion", "shadcn"]) {
      expect(page.systems.map((preset) => preset.id)).toContain(id);
    }
    for (const id of ["design-review", "design-brief", "creative-director", "design-md"]) {
      expect(page.skills.map((preset) => preset.id)).toContain(id);
    }
  });

  test("summaries carry a category and nothing that would break the RPC schema", async () => {
    const page = await store.list({ kind: "system", limit: 5 });
    for (const preset of page.systems) {
      expect(typeof preset.category).toBe("string");
      expect(Object.keys(preset).sort()).toEqual(
        [
          "category",
          "creatable",
          "entry",
          "fileCount",
          "id",
          "kind",
          "license",
          "name",
          "summary",
        ].sort(),
      );
    }
  });

  test("lists craft rulebooks and scaffolds by kind", async () => {
    const craft = await store.list({ kind: "craft" });
    expect(craft.craft.map((preset) => preset.id)).toContain("typography");
    const scaffolds = await store.list({ kind: "scaffold" });
    expect(scaffolds.scaffolds.map((preset) => preset.id)).toContain("iphone-frame");
  });

  test("filters by query across kinds and ranks the exact name first", async () => {
    const page = await store.list({ query: "STRIPE" });
    expect(page.systems[0].id).toBe("stripe");
    const two = await store.list({ kind: "system", query: "productivity linear" });
    expect(two.systems.map((preset) => preset.id)).toContain("linear-app");
    expect((await store.list({ query: "zzzz-no-such-preset" })).systems).toEqual([]);
  });

  test("filters by exact category", async () => {
    const page = await store.list({ kind: "system", category: "Developer Tools" });
    expect(page.systems.length).toBeGreaterThan(5);
    expect(page.systems.every((preset) => preset.category === "Developer Tools")).toBe(true);
    expect((await store.list({ kind: "system", category: "developer tools" })).systems).toEqual([]);
  });

  test("pages one kind with a cursor and reaches every item exactly once", async () => {
    const all = (await store.list({ kind: "template" })).templates;
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 100; guard += 1) {
      const page = await store.list({ kind: "template", limit: 20, cursor });
      expect(page.systems).toEqual([]);
      expect(page.templates.length).toBeLessThanOrEqual(20);
      seen.push(...page.templates.map((preset) => preset.id));
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    expect(seen).toEqual(all.map((preset) => preset.id));
    expect(new Set(seen).size).toBe(seen.length);
  });

  test("paging combines with a category", async () => {
    const first = await store.list({ kind: "system", category: "Modern & Minimal", limit: 4 });
    expect(first.systems).toHaveLength(4);
    expect(first.nextCursor).toBe("4");
    const rest = await store.list({
      kind: "system",
      category: "Modern & Minimal",
      limit: 4,
      cursor: "4",
    });
    expect(rest.systems.every((preset) => preset.category === "Modern & Minimal")).toBe(true);
    expect(rest.systems.map((preset) => preset.id)).not.toContain(first.systems[0].id);
  });

  test("reads a system's default file and a named file", async () => {
    const detail = await store.get("system", "claude");
    expect(detail.file?.path).toBe("DESIGN.md");
    expect(detail.preset.files).toContain("tokens.css");
    expect(detail.preset.category).toBe("AI & LLM");
    const kit = await store.get("system", "claude", "system/kit.dark.html");
    expect(kit.file?.mediaType).toBe("text/html");
  });

  test("reads a template's entry, and craft and scaffold files", async () => {
    const templates = (await store.list({ kind: "template" })).templates;
    const creatable = templates.find((preset) => preset.creatable)!;
    const detail = await store.get("template", creatable.id);
    expect(detail.file?.path).toBe(creatable.entry);
    expect((await store.get("craft", "color")).file?.content).toContain("Color craft rules");
    expect((await store.get("scaffold", "iphone-frame")).file?.path).toBe("iphone.jsx");
  });

  test("keeps the coded errors", async () => {
    await expect(store.get("system", "nope")).rejects.toThrow("LYRE_DESIGN_PRESET_NOT_FOUND");
    await expect(store.get("system", "claude", "missing.css")).rejects.toThrow(
      "LYRE_DESIGN_PRESET_FILE_NOT_FOUND",
    );
    await expect(store.get("system", "../index")).rejects.toThrow("LYRE_DESIGN_PRESET_NOT_FOUND");
    await expect(store.get("skill", "claude")).rejects.toThrow("LYRE_DESIGN_PRESET_NOT_FOUND");
  });
});

describe("lazy loading", () => {
  const roots: string[] = [];
  afterAll(async () => {
    await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })));
  });

  async function fixture(): Promise<string> {
    const root = await mkdtemp(path.join(tmpdir(), "amble-presets-"));
    roots.push(root);
    await mkdir(path.join(root, "system"), { recursive: true });
    const item = (id: string) => ({
      id,
      kind: "system",
      name: id,
      summary: `${id} summary`,
      license: "Apache-2.0",
      category: "Test",
      fileCount: 1,
      entry: "DESIGN.md",
      creatable: false,
      bytes: 10,
    });
    await writeFile(
      path.join(root, "index.json"),
      JSON.stringify({ items: [item("alpha"), item("beta")] }),
    );
    await writeFile(
      path.join(root, "system", "alpha.json"),
      JSON.stringify({
        files: [{ path: "DESIGN.md", mediaType: "text/markdown", content: "# alpha" }],
      }),
    );
    return root;
  }

  test("listing reads only the index, never a preset file", async () => {
    const root = await fixture();
    const lazy = createFilePresetStore({ directory: root });
    const page = await lazy.list({ kind: "system" });
    expect(page.systems.map((preset) => preset.id)).toEqual(["alpha", "beta"]);
    // beta has no preset file on disk: listing worked, reading it fails.
    await expect(lazy.get("system", "beta")).rejects.toThrow();
    expect((await lazy.get("system", "alpha")).file?.content).toBe("# alpha");
  });

  test("an explicit directory wins over the host plugin directory and the module location", () => {
    const candidates = presetDirectoryCandidates({
      directory: "first",
      pluginDirectory: path.join("a", "b"),
    });
    expect(candidates[0]).toBe("first");
    expect(candidates).toContain(path.join("a", "b", "presets"));
  });
});
