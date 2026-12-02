import { ExportProbe } from "../../export/probe";
import type { ToolbarAction } from "../registry";

/**
 * Stream D (exports, system page, DESIGN.md baton, token extraction) owns this file. List its
 * toolbar actions here; client/toolbar/registry.ts already imports this array.
 *
 * The probe draws nothing. It asks the host once whether a local browser can render PNG and PDF,
 * so the Export menu lists those formats only where they can work.
 */
export const streamDToolbarActions: readonly ToolbarAction[] = [
  {
    id: "export-probe",
    slot: "right",
    order: 35,
    Component: ExportProbe,
    compactInline: true,
    visible: (studio) => studio.session.state.active.kind === "design" && studio.platform === "web",
  },
];
