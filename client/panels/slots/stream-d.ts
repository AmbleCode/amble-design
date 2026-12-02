import { a11yPanel } from "../../a11y/a11y-panel";
import { systemPanel } from "../../system/system-panel";
import type { StudioPanel } from "../registry";

/**
 * Stream D (exports, system page, DESIGN.md baton, token extraction) owns this file. List its side
 * panels here; client/panels/registry.ts already imports this array.
 */
export const streamDPanels: readonly StudioPanel[] = [systemPanel, a11yPanel];
