import { describe, expect, test } from "vitest";
import { createFilePresetStore } from "../server/presets/store";
import {
  inferTemplateKind,
  presetEntryFile,
  presetKindLabel,
  withDesignSystem,
  type DesignPreset,
  type DesignPresetKind,
} from "./presets";

const store = createFilePresetStore();

async function load(kind: DesignPresetKind, id: string): Promise<DesignPreset> {
  const first = await store.get(kind, id);
  const files = await Promise.all(
    first.preset.files.map(async (path) => (await store.get(kind, id, path)).file!),
  );
  const { files: _paths, ...summary } = first.preset;
  return { ...summary, files };
}

describe("bundled presets", () => {
  test("design systems include previews, kits and locale translations", async () => {
    const claude = await load("system", "claude");
    const paths = claude.files.map((file) => file.path);
    expect(paths).toContain("DESIGN.md");
    expect(paths).toContain("tokens.css");
    expect(paths).toContain("preview/colors.html");
    expect(paths).toContain("system/kit.html");
    expect(paths).toContain("system/kit.dark.html");
    expect(paths).toContain("system/artifacts/deck.html");
    expect(presetEntryFile(claude)?.path).toBe("system/kit.html");

    const stripe = await load("system", "stripe");
    expect(stripe.files.some((file) => file.path === "DESIGN-de.md")).toBe(true);
    expect(stripe.files.some((file) => file.path === "DESIGN-ja.md")).toBe(true);
  });

  test("creatable templates point at self-contained HTML", async () => {
    const templates = (await store.list({ kind: "template" })).templates;
    const creatable = templates.filter((preset) => preset.creatable);
    expect(creatable.length).toBeGreaterThan(60);
    for (const preset of creatable.slice(0, 12)) {
      const detail = await store.get("template", preset.id);
      expect(detail.file?.mediaType).toBe("text/html");
      expect(detail.file?.content).toContain("<");
    }
  });

  test("labels every kind", () => {
    expect(presetKindLabel("system")).toBe("Design system");
    expect(presetKindLabel("craft")).toBe("Craft rules");
    expect(presetKindLabel("scaffold")).toBe("Scaffold");
    expect(presetKindLabel("template")).toBe("Template");
    expect(presetKindLabel("skill")).toBe("Skill");
  });

  test("infers a design kind from template wording", () => {
    expect(inferTemplateKind("Q3 slide deck")).toBe("deck");
    expect(inferTemplateKind("Pricing page")).toBe("page");
    expect(inferTemplateKind("Design system kit")).toBe("ui-kit");
  });

  test("injects the system tokens once, before </head>", async () => {
    const preset = await load("system", "claude");
    const html = "<!doctype html><html><head><title>x</title></head><body></body></html>";
    const once = withDesignSystem(html, preset);
    expect(once).toContain('data-amble-design-system="claude"');
    expect(once.indexOf("data-amble-design-system")).toBeLessThan(once.indexOf("</head>"));
    expect(withDesignSystem(once, preset)).toBe(once);
  });

  test("appends when a document has no head", async () => {
    const preset = await load("system", "stripe");
    const result = withDesignSystem("<section>hi</section>", preset);
    expect(result.startsWith("<section>hi</section>")).toBe(true);
    expect(result).toContain('data-amble-design-system="stripe"');
  });
});
