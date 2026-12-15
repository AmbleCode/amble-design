export type ViewportId = "desktop" | "tablet" | "mobile";

/** A zoom is a percentage, or "fit" to size a device frame to the stage. */
export type Zoom = "fit" | number;

export interface ViewportDefinition {
  id: ViewportId;
  label: string;
  /** Null means "as wide/high as the stage". */
  width: number | null;
  height: number | null;
}

export const VIEWPORTS: readonly ViewportDefinition[] = [
  { id: "desktop", label: "Desktop", width: null, height: null },
  { id: "tablet", label: "Tablet 820x1180", width: 820, height: 1180 },
  { id: "mobile", label: "Mobile 390x844", width: 390, height: 844 },
];

export const ZOOM_STEPS: readonly number[] = [25, 50, 75, 100, 125, 150, 200];
const STAGE_PADDING = 24;

export function viewportDefinition(id: ViewportId): ViewportDefinition {
  return VIEWPORTS.find((viewport) => viewport.id === id) ?? VIEWPORTS[0];
}

export function stepZoom(current: number, direction: 1 | -1): number {
  if (direction > 0) return ZOOM_STEPS.find((step) => step > current) ?? ZOOM_STEPS.at(-1)!;
  return [...ZOOM_STEPS].toReversed().find((step) => step < current) ?? ZOOM_STEPS[0];
}

export interface StageSize {
  width: number;
  height: number;
}

export interface FrameMetrics {
  /** Layout size of the document inside the frame, before scaling. */
  innerWidth: number;
  innerHeight: number;
  /** 1 means 100%. */
  scale: number;
  /** Size the scaled frame occupies on the stage. */
  outerWidth: number;
  outerHeight: number;
}

/**
 * Desktop lays the page out at stage size divided by the zoom, so it always fills the stage.
 * Tablet and mobile keep their device size; "fit" shrinks them to the stage and anything larger
 * scrolls.
 */
export function frameMetrics(
  viewport: ViewportDefinition,
  zoom: Zoom,
  stage: StageSize,
): FrameMetrics {
  if (viewport.width === null || viewport.height === null) {
    const scale = zoom === "fit" ? 1 : zoom / 100;
    return {
      innerWidth: stage.width / scale,
      innerHeight: stage.height / scale,
      scale,
      outerWidth: stage.width,
      outerHeight: stage.height,
    };
  }
  const fit = Math.min(
    1,
    Math.max(0.1, (stage.width - STAGE_PADDING * 2) / viewport.width),
    Math.max(0.1, (stage.height - STAGE_PADDING * 2) / viewport.height),
  );
  const scale = zoom === "fit" ? fit : zoom / 100;
  return {
    innerWidth: viewport.width,
    innerHeight: viewport.height,
    scale,
    outerWidth: Math.round(viewport.width * scale),
    outerHeight: Math.round(viewport.height * scale),
  };
}

export function zoomLabel(zoom: Zoom): string {
  return zoom === "fit" ? "Fit" : `${zoom}%`;
}
