import type { ComponentType } from "react";
import type { StudioApi } from "../state/studio-context";
import { streamBPanels } from "./slots/stream-b";
import { streamCPanels } from "./slots/stream-c";
import { streamDPanels } from "./slots/stream-d";

/** A side panel that opens beside the stage. Render it with useStudio(); it takes no props. */
export interface StudioPanel {
  /** Stable id, unique across panels. Reserved: comments, tweaks, revisions, system. */
  id: string;
  /** Function so a locale change after import still shows the right text. */
  title(): string;
  /** Lower sorts first in the toolbar and in compact menus. */
  order: number;
  /** False hides the panel and its toolbar button, e.g. no design is open. */
  available?(studio: StudioApi): boolean;
  Component: ComponentType;
}

/**
 * Every side panel. Add one by exporting it from a file under client/panels/ and listing it in
 * your stream's file in client/panels/slots/; this file does not change. Reserved ids and owners:
 *
 *   comments, tweaks  stream B
 *   revisions         stream C
 *   system            stream D (brand card, dark kit, preview pages, locales)
 */
export const STUDIO_PANELS: readonly StudioPanel[] = [
  ...streamBPanels,
  ...streamCPanels,
  ...streamDPanels,
]
  .slice()
  .sort((left, right) => left.order - right.order);

export function availablePanels(studio: StudioApi): StudioPanel[] {
  return STUDIO_PANELS.filter((panel) => panel.available?.(studio) ?? true);
}
