import type { ComponentType } from "react";
import type { MenuEntry } from "../ui/controls";
import type { StudioApi } from "../state/studio-context";
import { exportAction } from "./actions/export";
import { fullscreenAction } from "./actions/fullscreen";
import { panelsAction } from "./actions/panels";
import { saveAction } from "./actions/save";
import { viewModeAction } from "./actions/view-mode";
import { viewportAction } from "./actions/viewport";
import { zoomAction } from "./actions/zoom";
import { streamBToolbarActions } from "./slots/stream-b";
import { streamCToolbarActions } from "./slots/stream-c";
import { streamDToolbarActions } from "./slots/stream-d";

export type ToolbarSlot = "left" | "center" | "right";

/**
 * One control in the stage toolbar. The component takes no props: read everything with
 * useStudio(), and render nothing when it does not apply.
 */
export interface ToolbarAction {
  /** Stable id, unique across actions. */
  id: string;
  slot: ToolbarSlot;
  /** Lower sorts first within a slot. Core actions use multiples of 10. */
  order: number;
  Component: ComponentType;
  /** Compact layouts show only actions with `compactInline` in the bar. */
  compactInline?: boolean;
  /**
   * Entries this action adds to the compact "More" menu, or null for none. Provide it for every
   * action that is not `compactInline`, otherwise it is unreachable on a phone.
   */
  overflow?(studio: StudioApi): readonly MenuEntry[] | null;
  /** False hides the action, e.g. no design is open. */
  visible?(studio: StudioApi): boolean;
}

/**
 * Every toolbar action. Add one by exporting it from a file under client/toolbar/actions/ and
 * listing it in your stream's file in client/toolbar/slots/; this file does not change.
 */
export const TOOLBAR_ACTIONS: readonly ToolbarAction[] = [
  viewModeAction,
  viewportAction,
  zoomAction,
  panelsAction,
  fullscreenAction,
  exportAction,
  saveAction,
  ...streamBToolbarActions,
  ...streamCToolbarActions,
  ...streamDToolbarActions,
]
  .slice()
  .sort((left, right) => left.order - right.order);

export function toolbarActions(studio: StudioApi, slot?: ToolbarSlot): ToolbarAction[] {
  return TOOLBAR_ACTIONS.filter(
    (action) => (!slot || action.slot === slot) && (action.visible?.(studio) ?? true),
  );
}
