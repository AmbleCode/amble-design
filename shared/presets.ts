import type { DesignKind } from "./design";

export interface DesignPresetFile {
  path: string;
  mediaType: string;
  content: string;
}

/**
 * `craft` is OpenDesign's craft rulebooks. `scaffold` is Open CoDesign's device frames and
 * starters. The first three kinds shipped first and keep their own lists in the RPC output.
 */
export type DesignPresetKind = "system" | "skill" | "template" | "craft" | "scaffold";

export const DESIGN_PRESET_KINDS: readonly DesignPresetKind[] = [
  "system",
  "skill",
  "template",
  "craft",
  "scaffold",
];

export interface DesignPresetSummary {
  id: string;
  kind: DesignPresetKind;
  name: string;
  summary: string;
  license: string;
  /** Catalogue category such as "Developer Tools" or "Marketing". Absent in older fixtures. */
  category?: string;
  fileCount: number;
  entry: string | null;
  creatable: boolean;
}

export interface DesignPreset extends DesignPresetSummary {
  files: DesignPresetFile[];
}

/**
 * How callers reach preset data. The shipped implementation (server/presets/store.ts) reads one
 * small JSON file per preset on demand, so listing never loads preset contents.
 */
export interface DesignPresetListQuery {
  /** Limit the result to one kind. Omit to list every kind. */
  kind?: DesignPresetKind;
  /** Case-insensitive match against id, name, category and summary. Several words must all match. */
  query?: string;
  /** Exact category label, as reported in each summary's `category`. */
  category?: string;
  /** Page size, applied only when `kind` is set. */
  limit?: number;
  /** Opaque cursor from a previous page's `nextCursor`. */
  cursor?: string;
}

export interface DesignPresetListResult {
  systems: DesignPresetSummary[];
  skills: DesignPresetSummary[];
  templates: DesignPresetSummary[];
  craft: DesignPresetSummary[];
  scaffolds: DesignPresetSummary[];
  nextCursor: string | null;
}

export interface DesignPresetDetail {
  preset: DesignPresetSummary & { files: string[] };
  file: DesignPresetFile | null;
}

export interface DesignPresetStore {
  list(query?: DesignPresetListQuery): Promise<DesignPresetListResult>;
  /**
   * Read one preset and one of its files. Without `path` a system returns DESIGN.md, every other
   * kind its entry file. Throws LYRE_DESIGN_PRESET_NOT_FOUND or LYRE_DESIGN_PRESET_FILE_NOT_FOUND.
   */
  get(kind: DesignPresetKind, id: string, path?: string): Promise<DesignPresetDetail>;
}

/**
 * Copy a preset's `tokens.css` into a document's `<head>` so a starter design
 * uses that system's variables. The block is labelled and never duplicated.
 */
export function withDesignSystem(html: string, preset: Pick<DesignPreset, "id" | "files">): string {
  const css = preset.files.find((file) => file.path === "tokens.css")?.content;
  if (!css) return html;
  if (html.includes(`data-amble-design-system="${preset.id}"`)) return html;
  const block = `<style data-amble-design-system="${preset.id}">\n${css}\n</style>`;
  const head = /<\/head\s*>/iu.exec(html);
  if (head) return `${html.slice(0, head.index)}${block}\n${html.slice(head.index)}`;
  return `${html}\n${block}`;
}

export function presetEntryFile(preset: DesignPreset): DesignPresetFile | undefined {
  return preset.files.find((file) => file.path === preset.entry) ?? preset.files[0];
}

export function presetKindLabel(kind: DesignPresetKind): string {
  if (kind === "system") return "Design system";
  if (kind === "skill") return "Skill";
  if (kind === "craft") return "Craft rules";
  if (kind === "scaffold") return "Scaffold";
  return "Template";
}

/** Same wording rules the server uses when importing artifacts. */
export function inferTemplateKind(name: string, summary = ""): DesignKind {
  const value = `${name} ${summary}`.toLowerCase();
  if (/(deck|slide|presentation)/u.test(value)) return "deck";
  if (/(one[- ]?pager|memo|brief|sheet)/u.test(value)) return "one-pager";
  if (/(kit|component|system)/u.test(value)) return "ui-kit";
  return "page";
}
