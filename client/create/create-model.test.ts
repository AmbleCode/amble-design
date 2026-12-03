import { describe, expect, test } from "vitest";
import { createFilePresetStore } from "../../server/presets/store";
import { buildAgentBrief, buildCreatePlan, DESIGN_TYPE_CARDS, initialChoice } from "./create-model";
import { designTemplate } from "../../shared/templates";

const store = createFilePresetStore();
const getPreset = (kind: "system" | "template", id: string, path?: string) =>
  store.get(kind, id, path);

describe("buildCreatePlan", () => {
  test("a starter alone keeps its layout and the chosen kind", async () => {
    const plan = await buildCreatePlan(
      { ...initialChoice, kind: "deck", starterId: "deck" },
      getPreset,
    );
    expect(plan.kind).toBe("deck");
    expect(plan.html).toBe(designTemplate("deck").html);
    expect(plan.title).toBe(designTemplate("deck").label);
  });

  test("a typed title wins", async () => {
    const plan = await buildCreatePlan({ ...initialChoice, title: "  Q3 launch " }, getPreset);
    expect(plan.title).toBe("Q3 launch");
  });

  test("a design system injects its tokens once", async () => {
    const plan = await buildCreatePlan({ ...initialChoice, systemId: "claude" }, getPreset);
    expect(plan.html).toContain('data-amble-design-system="claude"');
    expect(plan.html.match(/data-amble-design-system="claude"/gu)).toHaveLength(1);
  });

  test("a template replaces the starter and infers the kind", async () => {
    const template = (await store.list({ kind: "template" })).templates.find(
      (preset) => preset.creatable,
    )!;
    const plan = await buildCreatePlan({ ...initialChoice, templateId: template.id }, getPreset);
    expect(plan.title).toBe(template.name);
    expect(plan.html).not.toBe(designTemplate("landing").html);
  });

  test("the four type cards map to real starters", () => {
    expect(DESIGN_TYPE_CARDS.map((card) => card.kind)).toEqual([
      "page",
      "deck",
      "one-pager",
      "ui-kit",
    ]);
    for (const card of DESIGN_TYPE_CARDS) {
      expect(designTemplate(card.starterId).id).toBe(card.starterId);
    }
  });
});

describe("buildAgentBrief", () => {
  test("names the design, kind, system and template", async () => {
    const systems = (await store.list({ kind: "system" })).systems;
    const brief = buildAgentBrief(
      { ...initialChoice, title: "Pitch", kind: "deck", systemId: "stripe" },
      systems,
      [],
    );
    expect(brief).toContain("Design: Pitch");
    expect(brief).toContain("Kind: Deck");
    expect(brief).toContain('get_design_preset kind "system" id "stripe"');
    expect(brief).toContain("Template: none");
  });
});
