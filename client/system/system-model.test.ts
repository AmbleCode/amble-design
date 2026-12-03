import { describe, expect, test } from "vitest";
import {
  entriesForTheme,
  excerpt,
  filterSystems,
  hasDarkTokens,
  indexSystemFiles,
  localeName,
  parseSystemManifest,
  readableOn,
  systemTokens,
  systemUsedByHtml,
} from "./system-model";

const FILES = [
  "DESIGN.md",
  "DESIGN-de.md",
  "DESIGN-pt-BR.md",
  "DESIGN-ar.md",
  "USAGE.md",
  "manifest.json",
  "tokens.css",
  "design-tokens.json",
  "preview/spacing.html",
  "preview/colors.html",
  "preview/typography.html",
  "system/kit.html",
  "system/kit.dark.html",
  "system/index.html",
  "system/artifacts/landing.html",
  "system/artifacts/deck.html",
  "source/evidence.md",
];

describe("indexSystemFiles", () => {
  test("groups preview pages, kits, samples, locales and token files", () => {
    const index = indexSystemFiles(FILES);
    expect(index.previewPages.map((page) => page.path)).toEqual([
      "preview/colors.html",
      "preview/spacing.html",
      "preview/typography.html",
    ]);
    expect(index.previewPages[0].label).toBe("Colors");
    expect(index.kits).toEqual({ light: "system/kit.html", dark: "system/kit.dark.html" });
    expect(index.samples.map((sample) => sample.label)).toEqual(["Deck", "Landing"]);
    expect(index.locales.map((locale) => locale.code)).toEqual(["ar", "de", "pt-BR"]);
    expect(index).toMatchObject({ tokensCss: true, tokensJson: true, manifest: true });
  });

  test("uses manifest order and titles, and degrades to empty groups", () => {
    const manifest = parseSystemManifest(
      JSON.stringify({
        category: "AI & LLM",
        description: "A system",
        source: { origin: "OpenDesign curated" },
        preview: {
          pages: [
            { path: "preview/typography.html", role: "typography", title: "Type" },
            { path: "preview/colors.html", title: "Palette" },
          ],
        },
      }),
    );
    expect(manifest).toMatchObject({ category: "AI & LLM", origin: "OpenDesign curated" });
    const index = indexSystemFiles(FILES, manifest);
    expect(index.previewPages.map((page) => page.label)).toEqual(["Type", "Palette", "Spacing"]);
    const bare = indexSystemFiles(["DESIGN.md"]);
    expect(bare).toEqual({
      previewPages: [],
      kits: { light: null, dark: null },
      samples: [],
      locales: [],
      tokensCss: false,
      tokensJson: false,
      manifest: false,
    });
    expect(indexSystemFiles(["components.html"]).kits.light).toBe("components.html");
  });

  test("tolerates a bad manifest", () => {
    expect(parseSystemManifest("{ nope")).toBeNull();
    expect(parseSystemManifest(null)).toBeNull();
    expect(parseSystemManifest("[]")).toMatchObject({ pages: [] });
  });
});

describe("system tokens", () => {
  const CSS = `:root{--bg:#f5f4ed;--fg:#141413;--accent:#c96442;--radius-md:8px;--font-body:"Inter",sans-serif}
  [data-theme="dark"]{--bg:#141413;--fg:#f5f4ed;--extra:#222222}`;

  test("reads tokens.css and falls back to design-tokens.json", () => {
    const tokens = systemTokens(CSS, null)!;
    expect(tokens.colors.length).toBeGreaterThan(3);
    const fromJson = systemTokens(
      "",
      JSON.stringify({ tokens: [{ name: "--bg", value: "#fff", type: "color" }] }),
    )!;
    expect(fromJson.colors[0].hex).toBe("#ffffff");
    expect(systemTokens("body{}", "not json")).toBeNull();
    expect(systemTokens(undefined, undefined)).toBeNull();
  });

  test("switches between light and dark values", () => {
    const { colors } = systemTokens(CSS, null)!;
    expect(hasDarkTokens(colors)).toBe(true);
    const light = entriesForTheme(colors, "light");
    const dark = entriesForTheme(colors, "dark");
    expect(light.find((entry) => entry.name === "bg")?.hex).toBe("#f5f4ed");
    expect(dark.find((entry) => entry.name === "bg")?.hex).toBe("#141413");
    expect(dark.find((entry) => entry.name === "accent")?.hex).toBe("#c96442");
    expect(dark.map((entry) => entry.name)).toContain("extra");
    expect(light.map((entry) => entry.name)).not.toContain("extra");
    expect(hasDarkTokens(light)).toBe(false);
  });

  test("picks readable text for swatches", () => {
    expect(readableOn("#ffffff")).toBe("#000000");
    expect(readableOn("#141413")).toBe("#ffffff");
    expect(readableOn("#c96442")).toBe("#ffffff");
    expect(readableOn("oklch(1 0 0)")).toBeNull();
    expect(readableOn(undefined)).toBeNull();
  });
});

describe("small helpers", () => {
  test("finds the system a design was built with", () => {
    expect(systemUsedByHtml('<head><style data-amble-design-system="claude">:root{}</style>')).toBe(
      "claude",
    );
    expect(systemUsedByHtml("<p>none</p>")).toBeNull();
    expect(systemUsedByHtml(undefined)).toBeNull();
  });

  test("filters systems by id, name and summary", () => {
    const systems = [
      { id: "claude", name: "Claude (Anthropic)", summary: "Warm parchment" },
      { id: "linear-app", name: "Linear", summary: "Dense and fast" },
    ];
    expect(filterSystems(systems, "parch").map((item) => item.id)).toEqual(["claude"]);
    expect(filterSystems(systems, "  ").length).toBe(2);
    expect(filterSystems(systems, "zzz")).toEqual([]);
  });

  test("names locales and cuts excerpts at a line", () => {
    expect(localeName("de")).toBe("Deutsch");
    expect(localeName("zz-ZZ")).toMatch(/zz/iu);
    const text = `${"a".repeat(70)}\n${"b".repeat(70)}\n${"c".repeat(70)}`;
    expect(excerpt(text, 100)).toBe(`${"a".repeat(70)}…`);
    expect(excerpt("short", 100)).toBe("short");
  });
});
