import { designKindLabels, type DesignKind } from "../../shared/design";
import type { DesignPresetSummary } from "../../shared/presets";
import { inferTemplateKind } from "../../shared/presets";

/** "all" or a category key: a summary's own `category`, else the kind inferred from its wording. */
export type PresetCategory = string;

export const ALL_CATEGORIES: PresetCategory = "all";

/** The kind-based categories used when a catalogue ships without real ones. */
export const PRESET_CATEGORIES: readonly PresetCategory[] = [
  "all",
  "page",
  "deck",
  "one-pager",
  "ui-kit",
];

/** How many presets the picker renders before "Show more". */
export const PRESET_PAGE_SIZE = 24;

/**
 * The preset's own catalogue category. Older hosts and fixtures report none, so fall back to the
 * design kind inferred from its wording.
 */
export function presetCategory(preset: DesignPresetSummary): PresetCategory {
  return preset.category ?? inferTemplateKind(preset.name, preset.summary);
}

export interface CategoryOption {
  id: PresetCategory;
  label: string;
  count: number;
}

function categoryLabel(id: PresetCategory): string {
  return id in designKindLabels ? designKindLabels[id as DesignKind] : id;
}

/** Distinct categories, largest first, so the chips that matter most come first. */
export function categoryOptions(presets: readonly DesignPresetSummary[]): CategoryOption[] {
  const counts = new Map<PresetCategory, number>();
  for (const preset of presets) {
    const key = presetCategory(preset);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([id, count]) => ({ id, label: categoryLabel(id), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** Every whitespace-separated word must appear in the id, name, category or summary. */
export function filterPresets(
  presets: readonly DesignPresetSummary[],
  query: string,
  category: PresetCategory = ALL_CATEGORIES,
): DesignPresetSummary[] {
  const words = query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  return presets.filter((preset) => {
    if (category !== ALL_CATEGORIES && presetCategory(preset) !== category) return false;
    if (words.length === 0) return true;
    const haystack =
      `${preset.id} ${preset.name} ${preset.category ?? ""} ${preset.summary}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

/** The first `pages` pages of `matches`, plus how many are still hidden. */
export function pagePresets<Item>(
  matches: readonly Item[],
  pages: number,
  size: number = PRESET_PAGE_SIZE,
): { shown: Item[]; remaining: number } {
  const end = Math.max(1, pages) * size;
  return { shown: matches.slice(0, end), remaining: Math.max(0, matches.length - end) };
}

/** Whether a preset's entry file is an HTML page the picker can preview. */
export function previewPath(preset: DesignPresetSummary): string | null {
  return preset.entry && /\.html?$/iu.test(preset.entry) ? preset.entry : null;
}
