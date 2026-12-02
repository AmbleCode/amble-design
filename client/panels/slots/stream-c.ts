import { revisionsPanel } from "../../revisions/revisions-panel";
import { variantsPanel } from "../../variants/variants-panel";
import type { StudioPanel } from "../registry";

/**
 * Stream C (revisions, duplicate, reorder, deck mode) owns this file. List its side panels here;
 * client/panels/registry.ts already imports this array.
 */
export const streamCPanels: readonly StudioPanel[] = [revisionsPanel, variantsPanel];
