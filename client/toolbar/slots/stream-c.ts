import { deckNotesAction, deckPresentAction } from "../../deck/toolbar";
import { breakpointsAction } from "../actions/breakpoints";
import type { ToolbarAction } from "../registry";

/**
 * Stream C (revisions, duplicate, reorder, deck mode) owns this file. List its toolbar actions
 * here; client/toolbar/registry.ts already imports this array.
 */
export const streamCToolbarActions: readonly ToolbarAction[] = [
  deckPresentAction,
  deckNotesAction,
  breakpointsAction,
];
