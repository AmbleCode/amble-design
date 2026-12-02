import { createContext } from "react";

/** The horizontal toolbar scroller needs viewport-anchored menus to escape clipping. */
export const ViewportMenuContext = createContext(false);

/** Gap kept between a popover and the window edge. */
export const MENU_EDGE = 16;
/** A popover never gets shorter than about three rows, even when the anchor is low. */
export const MENU_MIN_HEIGHT = 120;

/**
 * Tallest a popover may be. With a known anchor it is the room below the anchor; without one
 * (native, or no layout rect) it is 60% of the window. Never taller than the window less its edges.
 */
export function menuMaxHeight(windowHeight: number, anchorBottom: number | null): number {
  const room = anchorBottom === null ? windowHeight * 0.6 : windowHeight - anchorBottom - MENU_EDGE;
  const ceiling = windowHeight - MENU_EDGE * 2;
  return Math.max(MENU_MIN_HEIGHT, Math.min(room, ceiling));
}
