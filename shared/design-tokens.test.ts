import { describe, expect, test } from "vitest";
import { validateDesignMd } from "./design-md";
import {
  classifyToken,
  detectTokenFormat,
  extractDesignTokens,
  TOKEN_SOURCE_MAX_CHARS,
  toHex,
} from "./design-tokens";

const CSS = `
/* Brand */
:root {
  --bg: #F5F4ED;
  --accent: #c96442;
  --accent-soft: rgb(201 100 66 / 50%);
  --link: var(--accent);
  --muted: hsl(40, 3%, 36%);
  --font-sans: "Inter", system-ui, sans-serif;
  --font-weight-bold: 700;
  --text-xl: 1.25rem;
  --leading-tight: 1.2;
  --tracking-tight: -0.02em;
  --radius-md: 8px;
  --space-4: 1rem;
  --shadow-card: 0 1px 2px rgba(0,0,0,.2);
  --z-modal: 40;
  --missing: var(--nope);
  --icon: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg'/>");
}
@media (prefers-color-scheme: dark) { :root { --bg: #141413; } }
[data-theme="night"] { --bg: #000000; }
.btn { --local: #fff; }
@theme { --color-brand-500: oklch(0.7 0.1 30); }
`;

describe("extractDesignTokens (css)", () => {
  const result = extractDesignTokens(CSS);
  const byName = <Item extends { name: string; theme?: string }>(
    list: Item[],
    name: string,
    theme?: string,
  ) => list.find((entry) => entry.name === name && entry.theme === theme);

  test("classifies colours, type, spacing, radii and shadows", () => {
    expect(result.format).toBe("css");
    expect(byName(result.colors, "bg")).toMatchObject({ value: "#F5F4ED", hex: "#f5f4ed" });
    expect(byName(result.colors, "accent-soft")).toMatchObject({ hex: "#c9644280" });
    expect(byName(result.colors, "muted")?.hex).toMatch(/^#[0-9a-f]{6}$/u);
    expect(byName(result.colors, "color-brand-500")).toMatchObject({ value: "oklch(0.7 0.1 30)" });
    expect(byName(result.colors, "color-brand-500")).not.toHaveProperty("hex");
    expect(result.typography.map((entry) => `${entry.name}:${entry.property}`)).toEqual(
      expect.arrayContaining([
        "font-sans:fontFamily",
        "font-weight-bold:fontWeight",
        "text-xl:fontSize",
        "leading-tight:lineHeight",
        "tracking-tight:letterSpacing",
      ]),
    );
    expect(result.radii[0]).toMatchObject({ name: "radius-md", value: "8px" });
    expect(result.spacing[0]).toMatchObject({ name: "space-4", value: "1rem" });
    expect(result.shadows[0].name).toBe("shadow-card");
  });

  test("resolves var() references, keeps theme blocks apart and ignores component scopes", () => {
    expect(byName(result.colors, "link")).toMatchObject({ value: "#c96442", hex: "#c96442" });
    expect(byName(result.colors, "bg", "dark")).toMatchObject({ hex: "#141413" });
    expect(byName(result.colors, "bg", '[data-theme="night"]')).toMatchObject({ hex: "#000000" });
    expect(result.colors.find((entry) => entry.name === "local")).toBeUndefined();
    expect(result.warnings.map((warning) => warning.code)).toEqual(
      expect.arrayContaining(["css.scoped-ignored", "css.unresolved-var", "color.unconverted"]),
    );
    expect(result.otherCount).toBeGreaterThanOrEqual(2);
  });

  test("builds DESIGN.md frontmatter that the validator accepts", () => {
    const frontmatter = result.designMdFrontmatter;
    expect(frontmatter).toContain('"bg": "#f5f4ed"');
    expect(frontmatter).toContain("rounded:");
    expect(frontmatter).not.toContain("oklch");
    const check = validateDesignMd(`${frontmatter}\n# Tokens\n\n## Colors\n\nbg #f5f4ed\n`);
    expect(check.findings.filter((item) => item.severity === "error")).toEqual([]);
    expect(result.nextStep).toContain("set_workspace_design_system");
  });

  test("reports an input with no custom properties", () => {
    const empty = extractDesignTokens("body { color: red }", "css");
    expect(empty.colors).toEqual([]);
    expect(empty.warnings[0].code).toBe("css.none");
  });
});

describe("extractDesignTokens (tailwind)", () => {
  const CONFIG = `
  /** @type {import('tailwindcss').Config} */
  const colors = require('tailwindcss/colors');
  module.exports = {
    content: ["./src/**/*.{ts,tsx}"],
    theme: {
      colors: { transparent: 'transparent', white: "#ffffff", gray: colors.gray },
      fontFamily: { sans: ['Inter', 'system-ui', "Segoe UI"], mono: ["ui-monospace"] },
      extend: {
        colors: {
          brand: { DEFAULT: '#c96442', 50: '#fdf3ef', 900: 'hsl(14 55% 20%)' },
          [dynamic]: 'x',
          ...other,
        },
        fontSize: { lg: ['1.125rem', { lineHeight: '1.75rem', letterSpacing: '-0.01em' }], sm: ['0.875rem', '1.25rem'] },
        borderRadius: { md: '0.375rem', full: 9999 },
        spacing: { 18: '4.5rem', gutter: \`\${1 + 1}rem\` },
        boxShadow: { card: '0 1px 3px rgb(0 0 0 / .1)' },
      },
    },
    plugins: [require('@tailwindcss/typography')],
  };`;
  const result = extractDesignTokens(CONFIG);

  test("reads literal values and never evaluates anything", () => {
    expect(result.format).toBe("tailwind");
    expect(result.colors.map((entry) => entry.name)).toEqual(
      expect.arrayContaining(["white", "brand", "brand-50", "brand-900"]),
    );
    expect(result.colors.find((entry) => entry.name === "brand")?.hex).toBe("#c96442");
    expect(result.colors.find((entry) => entry.name === "brand-900")?.hex).toMatch(
      /^#[0-9a-f]{6}$/u,
    );
    const sans = result.typography.find(
      (entry) => entry.property === "fontFamily" && entry.name === "sans",
    );
    expect(sans?.value).toBe('Inter, system-ui, "Segoe UI"');
    expect(
      result.typography
        .filter((entry) => entry.name === "lg")
        .map((entry) => `${entry.property}=${entry.value}`)
        .sort(),
    ).toEqual(["fontSize=1.125rem", "letterSpacing=-0.01em", "lineHeight=1.75rem"]);
    expect(
      result.typography.find((entry) => entry.property === "lineHeight" && entry.name === "sm")
        ?.value,
    ).toBe("1.25rem");
    expect(result.radii.map((entry) => entry.value)).toEqual(["0.375rem", "9999"]);
    expect(result.spacing.find((entry) => entry.name === "18")?.value).toBe("4.5rem");
    expect(result.shadows[0].name).toBe("card");
  });

  test("warns about computed values instead of guessing", () => {
    const paths = result.warnings
      .filter((warning) => warning.code === "tailwind.opaque")
      .map((warning) => warning.path);
    expect(paths).toEqual(
      expect.arrayContaining(["theme.colors.gray", "theme.extend.spacing.gutter"]),
    );
    expect(result.colors.find((entry) => entry.name === "gray")).toBeUndefined();
  });

  test("reports configs without a theme", () => {
    expect(
      extractDesignTokens("module.exports = { content: [] }", "tailwind").warnings[0].code,
    ).toBe("tailwind.no-theme");
  });
});

describe("extractDesignTokens (DTCG)", () => {
  const JSON_TOKENS = JSON.stringify({
    color: {
      $type: "color",
      brand: { $value: "#c96442" },
      ink: { $value: { colorSpace: "srgb", components: [0.1, 0.1, 0.1] } },
      link: { $value: "{color.brand}" },
      broken: { $value: "{color.nope}" },
    },
    size: {
      $type: "dimension",
      radius: { md: { $value: { value: 8, unit: "px" } } },
      space: { 4: { $value: "16px" } },
    },
    font: {
      body: { $type: "fontFamily", $value: ["Inter", "sans-serif"] },
      heading: {
        $type: "typography",
        $value: { fontFamily: "{font.body}", fontSize: "32px", fontWeight: 700, lineHeight: 1.2 },
      },
    },
    motion: { $type: "duration", fast: { $value: "100ms" } },
  });
  const result = extractDesignTokens(JSON_TOKENS);

  test("reads typed groups, aliases and composite typography", () => {
    expect(result.format).toBe("dtcg");
    expect(result.colors.find((entry) => entry.name === "color-link")).toMatchObject({
      value: "#c96442",
      hex: "#c96442",
    });
    expect(result.colors.find((entry) => entry.name === "color-ink")?.hex).toBe("#1a1a1a");
    expect(result.radii[0]).toMatchObject({ name: "size-radius-md", value: "8px" });
    expect(result.spacing[0]).toMatchObject({ name: "size-space-4", value: "16px" });
    expect(result.typography.map((entry) => entry.property)).toEqual(
      expect.arrayContaining(["fontFamily", "fontSize", "fontWeight", "lineHeight"]),
    );
    expect(result.warnings.map((warning) => warning.code)).toContain("dtcg.unresolved-alias");
    expect(result.otherCount).toBe(1);
  });

  test("reads a compiled token list", () => {
    const list = extractDesignTokens(
      JSON.stringify({
        format: "od-design-tokens/v1",
        tokens: [
          { name: "--bg", value: "#f5f4ed", type: "color" },
          { name: "--radius-lg", value: "12px" },
        ],
      }),
    );
    expect(list.colors[0]).toMatchObject({ name: "bg", hex: "#f5f4ed" });
    expect(list.radii[0].name).toBe("radius-lg");
  });

  test("reports invalid JSON", () => {
    expect(extractDesignTokens("{ nope", "dtcg").warnings[0].code).toBe("dtcg.invalid-json");
  });
});

describe("helpers and limits", () => {
  test("detects the format", () => {
    expect(detectTokenFormat('{"a":{"$value":"#fff"}}')).toBe("dtcg");
    expect(detectTokenFormat(":root{--a:#fff}")).toBe("css");
    expect(detectTokenFormat("export default { theme: { extend: {} } }")).toBe("tailwind");
  });

  test("converts colours and classifies names", () => {
    expect(toHex("#abc")).toBe("#aabbcc");
    expect(toHex("#abcf")).toBe("#aabbcc");
    expect(toHex("rgb(255, 0, 0)")).toBe("#ff0000");
    expect(toHex("rgba(0 0 0 / 0.5)")).toBe("#00000080");
    expect(toHex("hsl(0 100% 50%)")).toBe("#ff0000");
    expect(toHex("oklch(0.5 0.1 20)")).toBeNull();
    expect(classifyToken("--text-primary", "#111")).toBe("color");
    expect(classifyToken("--text-lg", "1.125rem")).toBe("fontSize");
    expect(classifyToken("--border", "1px solid #ddd")).toBe("other");
  });

  test("bounds input size and token count", () => {
    expect(() => extractDesignTokens("a".repeat(TOKEN_SOURCE_MAX_CHARS + 1))).toThrow(
      /LYRE_DESIGN_TOKENS_TOO_LARGE/u,
    );
    const many = `:root{${Array.from({ length: 2500 }, (_, index) => `--c-${index}:#${String(100000 + index)};`).join("")}}`;
    const capped = extractDesignTokens(many);
    expect(capped.colors).toHaveLength(2000);
    expect(capped.truncated).toBe(true);
    const nested = `module.exports = { theme: { colors: ${"{ a: ".repeat(300)}'#fff'${" }".repeat(300)} } }`;
    expect(() => extractDesignTokens(nested, "tailwind")).not.toThrow();
  });
});
