/**
 * Inherited from Open CoDesign (OpenCoworkAI/open-codesign): packages/core/src/brand/
 * cssVarExtractor.test.ts, tailwindExtractor.test.ts and dtcgImporter.test.ts at commit
 * 88aaf2aac5741b3b2da0d27fce79a6baa46dde15, with their fixtures (../test-fixtures/open-codesign).
 * Copyright (c) 2026 OpenCoworkAI Contributors. MIT License; full text in
 * ../LICENSE-open-codesign. See docs/test-inheritance.md.
 *
 * Adapted: Amble's `extractDesignTokens` (./design-tokens) takes text and returns grouped,
 * normalised entries (colors, typography, spacing, radii, shadows) with no file reads, `origin`
 * or `schemaVersion` fields. The upstream inputs and the expected classifications are kept;
 * names use Amble's rules (dashes, and the leaf name for Tailwind configs).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractDesignTokens, type ExtractedTokens } from "./design-tokens";

const fixture = (name: string) =>
  readFileSync(new URL(`../test-fixtures/open-codesign/${name}`, import.meta.url), "utf8");

const names = (entries: readonly { name: string }[]) => entries.map((entry) => entry.name);
const typed = (tokens: ExtractedTokens, property: string) =>
  tokens.typography.filter((entry) => entry.property === property);

describe("CSS custom properties (upstream cssVarExtractor)", () => {
  const tokens = extractDesignTokens(fixture("tokens.css"));

  it("reads the file as css and finds colour tokens", () => {
    expect(tokens.format).toBe("css");
    expect(names(tokens.colors)).toEqual(
      expect.arrayContaining([
        "color-primary",
        "color-secondary",
        "color-background",
        "color-foreground",
      ]),
    );
  });

  it("extracts font families, sizes, spacing, radii and shadows", () => {
    expect(names(typed(tokens, "fontFamily"))).toEqual(["font-family-sans", "font-family-mono"]);
    expect(names(typed(tokens, "fontSize"))).toEqual([
      "font-size-sm",
      "font-size-base",
      "font-size-lg",
    ]);
    expect(names(tokens.spacing)).toEqual(["space-1", "space-2", "space-4"]);
    expect(names(tokens.radii)).toEqual(["radius-sm", "radius-md", "radius-lg"]);
    expect(names(tokens.shadows)).toEqual(["shadow-sm"]);
  });

  it("also picks up [data-theme] overrides and keeps them apart", () => {
    const background = tokens.colors.filter((entry) => entry.name === "color-background");
    expect(background.map((entry) => [entry.value, entry.theme])).toEqual([
      ["#fafafa", undefined],
      ["#1a1a1a", '[data-theme="dark"]'],
    ]);
  });

  it("classifies --text-* sizes as fontSize and colour variants as colour", () => {
    const result = extractDesignTokens(
      ":root {\n  --text-lg: 1.125rem;\n  --text-base: 1rem;\n  --text-primary: oklch(0.7 0.1 30);\n  --text-muted: #888888;\n}\n",
    );
    expect(names(typed(result, "fontSize"))).toEqual(["text-lg", "text-base"]);
    expect(names(result.colors)).toEqual(["text-primary", "text-muted"]);
  });

  it("classifies --border-radius-* as radius rather than colour", () => {
    const result = extractDesignTokens(":root {\n  --border-radius-md: 8px;\n  --border-color-muted: #ddd;\n}\n");
    expect(names(result.radii)).toEqual(["border-radius-md"]);
    expect(names(result.colors)).toEqual(["border-color-muted"]);
  });

  it("records the selector of a theme block and leaves :root tokens unchanged", () => {
    const result = extractDesignTokens(
      ':root {\n  --color-bg: #ffffff;\n}\n[data-theme="dark"] {\n  --color-bg: #000000;\n}\n:root[data-theme=contrast] {\n  --color-bg: #111111;\n}\n',
    );
    expect(result.colors.map((entry) => [entry.value, entry.theme])).toEqual([
      ["#ffffff", undefined],
      ["#000000", '[data-theme="dark"]'],
      ["#111111", ":root[data-theme=contrast]"],
    ]);
    expect("theme" in (result.colors[0] ?? {})).toBe(false);
  });
});

describe("Tailwind config and @theme (upstream tailwindExtractor)", () => {
  const tokens = extractDesignTokens(fixture("tailwind.config.js"));

  it("detects a Tailwind config and reads theme.colors and theme.extend.colors", () => {
    expect(tokens.format).toBe("tailwind");
    expect(names(tokens.colors)).toEqual(
      expect.arrayContaining(["white", "black", "brand-primary", "brand-secondary"]),
    );
  });

  it("extracts font sizes, families and radii", () => {
    expect(names(typed(tokens, "fontSize"))).toEqual(
      expect.arrayContaining(["base", "lg", "2xl"]),
    );
    const sans = typed(tokens, "fontFamily").find((entry) => entry.name === "sans");
    expect(sans?.value).toContain("Inter");
    expect(names(tokens.radii)).toContain("md");
  });

  it("does not return duplicate token names within a category", () => {
    for (const group of [tokens.colors, tokens.typography, tokens.spacing, tokens.radii]) {
      expect(new Set(names(group)).size).toBe(group.length);
    }
  });

  it("extracts tokens from every @theme block when several are present (v4)", () => {
    const result = extractDesignTokens(fixture("tailwind.v4.multi-theme.css"));
    expect(names(result.colors)).toEqual(
      expect.arrayContaining(["color-brand-primary", "color-brand-secondary", "color-accent"]),
    );
    expect(names(typed(result, "fontSize"))).toContain("font-size-base");
    expect(names(result.radii)).toContain("radius-md");
    expect(names(result.shadows)).toContain("shadow-lg");
  });

  it("does not end an @theme block on } inside a string literal (v4)", () => {
    const result = extractDesignTokens(
      '@theme {\n  --font-family-display: "Inter, backup }";\n  --color-brand-primary: #ff0000;\n}\n',
    );
    expect(names(typed(result, "fontFamily"))).toContain("font-family-display");
    expect(names(result.colors)).toContain("color-brand-primary");
  });

  it("ignores } inside a CSS comment (v4)", () => {
    const result = extractDesignTokens(
      "@theme {\n  /* close brace } in a comment */\n  --color-brand-secondary: #00ff00;\n}\n",
    );
    expect(names(result.colors)).toContain("color-brand-secondary");
  });

  it.each([
    ["inline", "--color-brand-x: #112233;", "colors", "color-brand-x"],
    ["static", "--spacing-y: 2px;", "spacing", "spacing-y"],
    ["reference", "--radius-z: 3px;", "radii", "radius-z"],
  ] as const)("reads @theme %s { ... } (v4)", (modifier, declaration, group, name) => {
    const result = extractDesignTokens(`@theme ${modifier} {\n  ${declaration}\n}\n`);
    expect(names(result[group])).toEqual([name]);
  });

  it("classifies v4 --font-* theme variables as font families and skips their sub-properties", () => {
    const result = extractDesignTokens(
      [
        "@theme {",
        "  --font-sans: Inter, ui-sans-serif, system-ui;",
        '  --font-display-serif: "Fraunces", serif;',
        '  --font-sans--font-feature-settings: "cv11";',
        "  --font-weight-bold: 700;",
        "}",
      ].join("\n"),
    );
    expect(typed(result, "fontFamily").map((entry) => [entry.name, entry.value])).toEqual([
      ["font-sans", "Inter, ui-sans-serif, system-ui"],
      ["font-display-serif", '"Fraunces", serif'],
    ]);
    expect(names(typed(result, "fontWeight"))).toEqual(["font-weight-bold"]);
  });
});

describe("Design Tokens (DTCG) JSON (upstream dtcgImporter)", () => {
  const tokens = extractDesignTokens(fixture("tokens.json"));

  it("detects dtcg and flattens nested groups into dash-joined names", () => {
    expect(tokens.format).toBe("dtcg");
    expect(names(tokens.colors)).toEqual([
      "color-brand-primary",
      "color-brand-secondary",
      "color-neutral-100",
      "color-neutral-900",
    ]);
  });

  it("keeps the written value of an explicitly typed colour", () => {
    expect(tokens.colors.find((entry) => entry.name === "color-brand-primary")?.value).toBe(
      "#D97757",
    );
  });

  it("inherits the group $type for children without their own", () => {
    expect(names(tokens.colors)).toContain("color-neutral-100");
  });

  it("extracts font families", () => {
    const sans = typed(tokens, "fontFamily").find(
      (entry) => entry.name === "typography-fontFamily-sans",
    );
    expect(sans?.value).toContain("Inter");
  });

  it("extracts spacing, radius and shadow tokens", () => {
    expect(names(tokens.spacing)).toEqual(
      expect.arrayContaining(["spacing-1", "spacing-2", "spacing-4"]),
    );
    expect(names(tokens.radii)).toEqual(["radius-sm", "radius-lg"]);
    expect(names(tokens.shadows)).toEqual(["shadow-sm"]);
  });

  it("classifies $type: dimension under typography.fontSize.* as fontSize, not spacing", () => {
    expect(names(typed(tokens, "fontSize"))).toEqual([
      "typography-fontSize-sm",
      "typography-fontSize-base",
    ]);
    expect(names(tokens.spacing)).not.toContain("typography-fontSize-sm");
  });

  it("does not coerce border-width style dimensions into spacing", () => {
    const result = extractDesignTokens(
      JSON.stringify({ border: { width: { thin: { $value: "1px", $type: "dimension" } } } }),
    );
    expect(names(result.spacing)).not.toContain("border-width-thin");
  });

  it("does not promote a generic $type: dimension with no path hint into spacing", () => {
    const result = extractDesignTokens(
      JSON.stringify({ misc: { thingy: { $value: "12px", $type: "dimension" } } }),
    );
    expect(names(result.spacing)).toEqual([]);
    expect(result.otherCount).toBe(1);
  });

  it("keeps a token of an unmapped type out of every category but counts it", () => {
    const result = extractDesignTokens(
      JSON.stringify({ misc: { mystery: { $value: "42deg", $type: "angle" } } }),
    );
    expect(result.otherCount).toBe(1);
    expect(result.warnings).toEqual([]);
  });

  it("handles non-object input without throwing", () => {
    for (const source of ["null", '"not-an-object"', "42", "[]"]) {
      const result = extractDesignTokens(source, "dtcg");
      expect(result.colors).toEqual([]);
      expect(result.spacing).toEqual([]);
    }
  });
});
