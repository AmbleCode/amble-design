import type { StageSize } from "./viewport";

/** One column of the side-by-side breakpoints view: a device-sized page. */
export interface Breakpoint {
  id: "desktop" | "tablet" | "mobile";
  width: number;
  height: number;
}

/** Widest first. Desktop is a laptop-class 1280x800 page, not the stage size. */
export const BREAKPOINTS: readonly Breakpoint[] = [
  { id: "desktop", width: 1280, height: 800 },
  { id: "tablet", width: 820, height: 1180 },
  { id: "mobile", width: 390, height: 844 },
];

export const BREAKPOINT_GAP = 24;
export const BREAKPOINT_PADDING = 24;
/** Room for the caption above each frame. */
export const BREAKPOINT_CAPTION = 28;
/** Below this the pages are unreadable, so the row scrolls instead of shrinking further. */
export const BREAKPOINT_MIN_SCALE = 0.2;

/** Anything with a layout size: a breakpoint, or a design shown beside others. */
export interface Sized {
  width: number;
  height: number;
}

export type BreakpointPlacement<Item extends Sized = Breakpoint> = Item & {
  /** Size on the stage after scaling. */
  outerWidth: number;
  outerHeight: number;
};

export interface BreakpointLayout<Item extends Sized = Breakpoint> {
  scale: number;
  placements: BreakpointPlacement<Item>[];
  /** Total content width, so the stage knows whether it must scroll sideways. */
  contentWidth: number;
  /** True when the minimum scale kept the row wider than the stage. */
  scrolls: boolean;
}

/**
 * One shared scale for every column keeps their relative sizes honest: a phone looks narrower than
 * a laptop, as it would on a desk. The scale is the largest (up to 100%) at which all columns fit
 * the stage, never below BREAKPOINT_MIN_SCALE.
 */
export function breakpointLayout<Item extends Sized = Breakpoint>(
  stage: StageSize,
  breakpoints: readonly Item[] = BREAKPOINTS as unknown as readonly Item[],
): BreakpointLayout<Item> {
  const gaps = BREAKPOINT_GAP * Math.max(0, breakpoints.length - 1);
  const totalWidth = breakpoints.reduce((sum, item) => sum + item.width, 0);
  const tallest = breakpoints.reduce((max, item) => Math.max(max, item.height), 1);
  const byWidth = (stage.width - BREAKPOINT_PADDING * 2 - gaps) / totalWidth;
  const byHeight = (stage.height - BREAKPOINT_PADDING * 2 - BREAKPOINT_CAPTION) / tallest;
  const raw = Math.min(1, byWidth, byHeight);
  const scale = Math.max(BREAKPOINT_MIN_SCALE, Number.isFinite(raw) ? raw : BREAKPOINT_MIN_SCALE);
  const placements = breakpoints.map((item) => ({
    ...item,
    outerWidth: Math.round(item.width * scale),
    outerHeight: Math.round(item.height * scale),
  }));
  const contentWidth =
    placements.reduce((sum, item) => sum + item.outerWidth, 0) + gaps + BREAKPOINT_PADDING * 2;
  return { scale, placements, contentWidth, scrolls: contentWidth > stage.width + 1 };
}
