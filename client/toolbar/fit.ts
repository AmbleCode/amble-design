/**
 * Decides which wide-toolbar actions stay in the bar and which move into the labelled More menu.
 * Pure so it can be tested without a renderer; the toolbar feeds it measured widths.
 */

export interface ToolbarFitItem {
  id: string;
  /** Actions in the same group sit together; a divider separates groups. */
  group: string;
  /** Measured width in px, or an estimate until the action has been laid out once. */
  width: number;
  /** False for actions that must stay in the bar (no overflow entries, or pinned). */
  droppable: boolean;
}

/** Actions that never move into More. Export and Save stay reachable at every width. */
export const PINNED_ACTION_IDS: readonly string[] = ["export", "save"];

/**
 * Lowest priority first: the first id here moves into More first. Ids that are not listed
 * (actions added by other streams) go before all of these.
 */
export const TOOLBAR_DROP_ORDER: readonly string[] = [
  "breakpoints",
  "zoom",
  "fullscreen",
  "deck-notes",
  "comment-mode",
  "deck-present",
  "viewport",
  "panels",
];

/** Width estimates (px) used until an action has been measured. Generous on purpose. */
export const ESTIMATED_ACTION_WIDTH: Readonly<Record<string, number>> = {
  "view-mode": 150,
  viewport: 124,
  breakpoints: 36,
  zoom: 132,
  "comment-mode": 112,
  panels: 220,
  "deck-present": 104,
  "deck-notes": 76,
  fullscreen: 36,
  export: 104,
  save: 132,
};
export const DEFAULT_ACTION_WIDTH = 120;
export const ESTIMATED_MORE_WIDTH = 88;

export function estimatedActionWidth(id: string): number {
  return ESTIMATED_ACTION_WIDTH[id] ?? DEFAULT_ACTION_WIDTH;
}

export interface ToolbarFitOptions {
  /** Width of the More menu button. */
  moreWidth: number;
  /** Gap between actions inside a group. */
  gap: number;
  /** Width a divider takes between two groups, including the pill's gaps around it. */
  separator: number;
}

export interface ToolbarFit {
  /** Ids that move into the More menu, in toolbar order. */
  dropped: string[];
  /** Width the remaining bar needs, More included. */
  used: number;
}

function dropRank(id: string): number {
  return TOOLBAR_DROP_ORDER.indexOf(id);
}

function usedWidth(
  items: readonly ToolbarFitItem[],
  dropped: ReadonlySet<string>,
  options: ToolbarFitOptions,
): number {
  const sums = new Map<string, { width: number; count: number }>();
  for (const item of items) {
    if (dropped.has(item.id)) continue;
    const group = sums.get(item.group) ?? { width: 0, count: 0 };
    group.width += item.width;
    group.count += 1;
    sums.set(item.group, group);
  }
  let total = 0;
  let groups = 0;
  for (const group of sums.values()) {
    total += group.width + options.gap * (group.count - 1);
    groups += 1;
  }
  if (dropped.size > 0) {
    total += options.moreWidth;
    groups += 1;
  }
  return total + options.separator * Math.max(0, groups - 1);
}

/**
 * Keeps every action inline when it fits `available`; otherwise moves the lowest-priority
 * droppable actions into More, one at a time, until the bar fits or nothing droppable is left.
 */
export function fitToolbar(
  items: readonly ToolbarFitItem[],
  available: number | null,
  options: ToolbarFitOptions,
): ToolbarFit {
  const dropped = new Set<string>();
  if (available === null) return { dropped: [], used: usedWidth(items, dropped, options) };
  const candidates = items
    .filter((item) => item.droppable)
    .sort((left, right) => dropRank(left.id) - dropRank(right.id));
  let used = usedWidth(items, dropped, options);
  for (const candidate of candidates) {
    if (used <= available) break;
    dropped.add(candidate.id);
    used = usedWidth(items, dropped, options);
  }
  return { dropped: items.filter((item) => dropped.has(item.id)).map((item) => item.id), used };
}
