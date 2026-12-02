import { LAYOUT } from "../ui/tokens";

export type DockMode = "docked" | "overlay";

/**
 * The dock stays a column beside the stage only while the stage keeps at least
 * `LAYOUT.minStageWidth`. Below that the dock floats over the stage as a drawer, so a slide or
 * preview is never squeezed to a sliver. `containerWidth` is the width of stage plus dock.
 */
export function dockMode(containerWidth: number | null): DockMode {
  if (containerWidth === null) return "docked";
  return containerWidth - LAYOUT.sidePanelWidth >= LAYOUT.minStageWidth ? "docked" : "overlay";
}

/** Width of the overlay drawer: the dock width, but never wider than the container less a gutter. */
export function overlayDockWidth(containerWidth: number | null, gutter: number): number {
  if (containerWidth === null) return LAYOUT.sidePanelWidth;
  return Math.max(0, Math.min(LAYOUT.sidePanelWidth, containerWidth - gutter));
}
