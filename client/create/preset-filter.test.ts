import { describe, expect, test } from "vitest";
import { createFilePresetStore } from "../../server/presets/store";
import type { DesignPresetSummary } from "../../shared/presets";
import {
  categoryOptions,
  filterPresets,
  pagePresets,
  presetCategory,
  previewPath,
} from "./preset-filter";

const store = createFilePresetStore();
const make = (id: string, extra: Partial<DesignPresetSummary> = {}): DesignPresetSummary => ({
  id,
  kind: "system",
  name: id.toUpperCase(),
  summary: `${id} summary`,
  license: "Apache-2.0",
  fileCount: 1,
  entry: "DESIGN.md",
  creatable: false,
  ...extra,
});

describe("filterPresets", () => {
  test("no query and all categories returns everything", async () => {
    const templates = (await store.list({ kind: "template" })).templates;
    expect(filterPresets(templates, "")).toHaveLength(templates.length);
  });

  test("matches id, name and summary case-insensitively, all words required", async () => {
    const templates = (await store.list({ kind: "template" })).templates;
    const sample = templates[0];
    const hits = filterPresets(templates, sample.name.toUpperCase());
    expect(hits.map((preset) => preset.id)).toContain(sample.id);
    expect(filterPresets(templates, `${sample.id} zzzz-not-present`)).toEqual([]);
  });

  test("a category keeps only presets in that real category", async () => {
    const systems = (await store.list({ kind: "system" })).systems;
    const tools = filterPresets(systems, "", "Developer Tools");
    expect(tools.length).toBeGreaterThan(5);
    expect(tools.every((preset) => preset.category === "Developer Tools")).toBe(true);
  });

  test("falls back to the inferred design kind when the catalogue has no categories", () => {
    const presets = [
      make("a", { name: "Pitch deck", summary: "slides" }),
      make("b", { name: "Pricing page", summary: "plans" }),
    ];
    expect(presetCategory(presets[0])).toBe("deck");
    expect(filterPresets(presets, "", "deck").map((preset) => preset.id)).toEqual(["a"]);
    expect(
      categoryOptions(presets)
        .map((option) => option.label)
        .sort(),
    ).toEqual(["Deck", "Page"]);
  });

  test("a query nothing matches is empty", async () => {
    const templates = (await store.list({ kind: "template" })).templates;
    expect(filterPresets(templates, "zzzz-no-such-template")).toEqual([]);
  });
});

describe("categoryOptions", () => {
  test("lists categories largest first with counts that add up", async () => {
    const systems = (await store.list({ kind: "system" })).systems;
    const options = categoryOptions(systems);
    expect(options.length).toBeGreaterThan(10);
    expect(options.reduce((sum, option) => sum + option.count, 0)).toBe(systems.length);
    for (let index = 1; index < options.length; index += 1) {
      expect(options[index - 1].count).toBeGreaterThanOrEqual(options[index].count);
    }
  });
});

describe("pagePresets", () => {
  test("shows a page at a time and reports what is left", () => {
    const items = Array.from({ length: 60 }, (_, index) => index);
    expect(pagePresets(items, 1, 24)).toEqual({ shown: items.slice(0, 24), remaining: 36 });
    expect(pagePresets(items, 3, 24).remaining).toBe(0);
    expect(pagePresets(items, 9, 24).shown).toHaveLength(60);
  });
});

describe("previewPath", () => {
  test("only HTML entries can be previewed", () => {
    expect(previewPath(make("a", { entry: "system/kit.html" }))).toBe("system/kit.html");
    expect(previewPath(make("b", { entry: "DESIGN.md" }))).toBeNull();
    expect(previewPath(make("c", { entry: null }))).toBeNull();
  });
});
