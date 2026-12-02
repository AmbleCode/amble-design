import { commentModeAction } from "../../comments/comment-mode-action";
import type { ToolbarAction } from "../registry";

/**
 * Stream B (comment mode and tweaks) owns this file. List its toolbar actions here;
 * client/toolbar/registry.ts already imports this array.
 */
export const streamBToolbarActions: readonly ToolbarAction[] = [commentModeAction];
