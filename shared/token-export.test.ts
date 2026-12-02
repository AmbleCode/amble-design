import { describe, expect, test } from "vitest";
import { extractDesignTokens, type ExtractedTokens } from "./design-tokens";
import {
  TOKEN_EXPORT_NO_TOKENS,
  exportDesignTokens,
  exportTokenSource,
  exportTokens,
  styleSheetsOf,
  tokensOfDesign,
} from "./token-export";

const PAGE = `<!doctype html><html><head><style>
:root {
  --bg: #F5F4ED;
  --accent: #c96442;
  --font-sans: "Inter", system-ui, sans-serif;
  --font-weight-bold: 700;
  --text-xl: 1.25rem;
  --leading-tight: 1.2;
  --radius-md: 8px;
  --space-4: 1rem;
  --shadow-card: 0 1px 2px rgba(0,0,0,.2);
}
@media (prefers-color-scheme: dark) { :root { --bg: #141413; } }
[data-theme="night"] { --bg: #000000; }
</style><style>.btn{color:var(--accent)}</style></head><body><p style="color:red">x</p></body></html>`;

describe("token export", () => {
  test("reads tokens from every style element of a design", () => {
    expect(styleSheetsOf(PAGE)).toContain("--accent");
    expect(styleSheetsOf(PAGE)).toContain(".btn");
    const tokens = tokensOfDesign(PAGE);
    expect(tokens.colors.map((entry) => entry.name)).toContain("bg");
  });

  test("css output declares default tokens on :root and themes in their own blocks", () => {
    const out = exportDesignTokens(PAGE, "css");
    expect(out).toMatchObject({
      format: "css",
      fileName: "tokens.css",
      mediaType: "text/css;charset=utf-8",
    });
    expect(out.content).toContain(":root {\n  --bg: #f5f4ed;");
    expect(out.content).toContain('--font-sans: "Inter", system-ui, sans-serif;');
    expect(out.content).toContain(
      "@media (prefers-color-scheme: dark) {\n  :root {\n    --bg: #141413;",
    );
    expect(out.content).toContain('[data-theme="night"] {\n  --bg: #000000;');
    expect(out.count).toBe(9);
  });

  test("css output round-trips through the extractor", () => {
    const out = exportDesignTokens(PAGE, "css");
    const again = extractDesignTokens(out.content, "css");
    const original = tokensOfDesign(PAGE);
    const names = (tokens: ExtractedTokens) =>
      [
        ...tokens.colors,
        ...tokens.typography,
        ...tokens.spacing,
        ...tokens.radii,
        ...tokens.shadows,
      ]
        .map((entry) => `${entry.name}|${entry.theme ?? ""}|${entry.hex ?? entry.value}`)
        .sort();
    expect(names(again)).toEqual(names(original));
  });

  test("tailwind output uses theme namespaces without doubling them", () => {
    const { content } = exportDesignTokens(PAGE, "tailwind");
    expect(content).toContain("@theme {");
    expect(content).toContain("--color-bg: #f5f4ed;");
    expect(content).toContain("--font-sans:");
    expect(content).not.toContain("--font-font-sans");
    expect(content).toContain("--text-xl: 1.25rem;");
    expect(content).toContain("--leading-tight: 1.2;");
    expect(content).toContain("--radius-md: 8px;");
    expect(content).toContain("--shadow-card:");
    expect(content).toContain("--font-weight-bold: 700;");
    // The dark override keeps the same Tailwind variable name.
    expect(content).toContain("--color-bg: #141413;");
  });

  test("dtcg output is typed JSON that the extractor reads back", () => {
    const { content, fileName } = exportDesignTokens(PAGE, "dtcg");
    expect(fileName).toBe("tokens.json");
    const json = JSON.parse(content);
    expect(json.color.bg).toMatchObject({ $value: "#f5f4ed", $type: "color" });
    expect(json.color.bg.$extensions["dev.lyre.design"].themes.dark).toBe("#141413");
    expect(json["font-family"]["font-sans"]).toMatchObject({
      $type: "fontFamily",
      $value: ["Inter", "system-ui", "sans-serif"],
    });
    expect(json["font-weight"]["font-weight-bold"]).toMatchObject({
      $value: 700,
      $type: "fontWeight",
    });
    expect(json["line-height"]["leading-tight"]).toMatchObject({ $value: 1.2, $type: "number" });
    expect(json.radius["radius-md"]).toMatchObject({ $value: "8px", $type: "dimension" });
    expect(json.shadow["shadow-card"].$description).toContain("CSS box-shadow");
    const again = extractDesignTokens(content, "dtcg");
    // The DTCG reader names a token by its path, so colour.bg comes back as color-bg.
    expect(again.colors.find((entry) => entry.name === "color-bg" && !entry.theme)?.hex).toBe(
      "#f5f4ed",
    );
  });

  test("a design with no tokens fails with a clear code instead of an empty file", () => {
    expect(() => exportDesignTokens("<p>hi</p>", "css")).toThrow(TOKEN_EXPORT_NO_TOKENS);
    expect(() => exportTokenSource("nothing here", "dtcg")).toThrow();
  });

  test("pasted text of any supported format can be re-exported", () => {
    const out = exportTokenSource(":root { --accent: #ff0000; --radius-lg: 12px }", "tailwind");
    expect(out.content).toContain("--color-accent: #ff0000;");
    const fromJson = exportTokenSource(
      JSON.stringify({ color: { brand: { $value: "#112233", $type: "color" } } }),
      "css",
    );
    expect(fromJson.content).toContain("--color-brand: #112233;");
  });

  test("names and values that could break out of a declaration are left out, with a warning", () => {
    const hostile: ExtractedTokens = {
      format: "css",
      colors: [
        { name: "ok", value: "#112233", hex: "#112233" },
        { name: "bad name;}", value: "#000000", hex: "#000000" },
        { name: "evil", value: "red; } body { display:none" },
        { name: "closer", value: "</style><script>x</script>" },
        { name: "themed", value: "#fff", hex: "#ffffff", theme: "} body { x:y" },
      ],
      typography: [],
      spacing: [],
      radii: [],
      shadows: [],
      otherCount: 0,
      warnings: [],
      truncated: true,
      designMdFrontmatter: "",
      nextStep: "",
    };
    for (const format of ["css", "tailwind", "dtcg"] as const) {
      const out = exportTokens(hostile, format);
      expect(out.content).not.toContain("display:none");
      expect(out.content).not.toContain("<script");
      expect(out.content).not.toContain("body {");
      expect(out.count).toBe(1);
      expect(out.warnings.map((warning) => warning.code)).toEqual(
        expect.arrayContaining(["export.skipped", "export.truncated"]),
      );
    }
  });
});
