import { designKindLabels, type DesignKind } from "../../shared/design";
import { DESIGN_BRIEF } from "../../shared/guide";
import type { DesignPresetDetail, DesignPresetSummary } from "../../shared/presets";
import { inferTemplateKind, withDesignSystem } from "../../shared/presets";
import { designTemplate } from "../../shared/templates";
import { t } from "../i18n";

/** The four kinds a person can start. Each maps to a built-in starter layout. */
export interface DesignTypeCard {
  kind: DesignKind;
  starterId: string;
}

export const DESIGN_TYPE_CARDS: readonly DesignTypeCard[] = [
  { kind: "page", starterId: "landing" },
  { kind: "deck", starterId: "deck" },
  { kind: "one-pager", starterId: "blank" },
  { kind: "ui-kit", starterId: "dashboard" },
];

export interface CreateChoice {
  title: string;
  kind: DesignKind;
  /** A built-in starter from shared/templates. */
  starterId: string;
  /** A bundled design system id, or "". */
  systemId: string;
  /** A bundled OpenDesign template id, or "". */
  templateId: string;
}

export const initialChoice: CreateChoice = {
  title: "",
  kind: "page",
  starterId: "landing",
  systemId: "",
  templateId: "",
};

export interface CreatePlan {
  title: string;
  kind: DesignKind;
  html: string;
}

type GetPreset = (
  kind: "system" | "template",
  id: string,
  path?: string,
) => Promise<DesignPresetDetail>;

/** Resolve a choice into the title, kind and complete HTML to store. */
export async function buildCreatePlan(
  choice: CreateChoice,
  getPreset: GetPreset,
): Promise<CreatePlan> {
  const starter = designTemplate(choice.starterId);
  let html = starter.html;
  let kind = choice.kind;
  let title = choice.title.trim() || starter.label;
  // The two preset reads do not depend on each other, so start both before waiting on either.
  const templateRead = choice.templateId ? getPreset("template", choice.templateId) : null;
  const systemRead = choice.systemId ? getPreset("system", choice.systemId, "tokens.css") : null;
  // A template failure ends the plan first; keep the system read from becoming unhandled.
  systemRead?.catch(() => undefined);
  if (templateRead) {
    const loaded = await templateRead;
    if (!loaded.file) throw new Error(t("create.error.noEntry"));
    html = loaded.file.content;
    kind = inferTemplateKind(loaded.preset.name, loaded.preset.summary);
    title = choice.title.trim() || loaded.preset.name;
  }
  if (systemRead) {
    const loaded = await systemRead;
    if (loaded.file) {
      html = withDesignSystem(html, { id: choice.systemId, files: [loaded.file] });
    }
  }
  return { title, kind, html };
}

/** The prompt that "Copy agent brief" puts on the clipboard. */
export function buildAgentBrief(
  choice: CreateChoice,
  systems: readonly DesignPresetSummary[],
  templates: readonly DesignPresetSummary[],
): string {
  const starter = designTemplate(choice.starterId);
  const system = systems.find((preset) => preset.id === choice.systemId);
  const preset = templates.find((candidate) => candidate.id === choice.templateId);
  const kind = preset ? inferTemplateKind(preset.name, preset.summary) : choice.kind;
  return [
    DESIGN_BRIEF,
    "",
    `Design: ${choice.title.trim() || preset?.name || starter.label}`,
    `Kind: ${designKindLabels[kind]}`,
    system
      ? `Design system: ${system.name} (get_design_preset kind "system" id "${system.id}")`
      : "Design system: none",
    preset
      ? `Template: ${preset.name} (get_design_preset kind "template" id "${preset.id}")`
      : "Template: none",
    "Brief: ",
  ].join("\n");
}
