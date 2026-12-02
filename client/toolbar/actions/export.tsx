import { ExportMenu, exportEntries } from "../../export/export-menu";
import type { ToolbarAction } from "../registry";

export const exportAction: ToolbarAction = {
  id: "export",
  slot: "right",
  order: 30,
  Component: ExportMenu,
  visible: (studio) => studio.session.state.active.kind === "design",
  overflow: exportEntries,
};
