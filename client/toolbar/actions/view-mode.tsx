import { t } from "../../i18n";
import { useStudio } from "../../state/studio-context";
import { Segmented } from "../../ui/controls";
import type { ToolbarAction } from "../registry";

function ViewModeControl() {
  const { session } = useStudio();
  return (
    <Segmented
      value={session.state.mode}
      onChange={session.setMode}
      options={[
        { value: "preview", label: t("toolbar.preview") },
        { value: "code", label: t("toolbar.code") },
      ]}
    />
  );
}

export const viewModeAction: ToolbarAction = {
  id: "view-mode",
  slot: "left",
  order: 10,
  Component: ViewModeControl,
  compactInline: true,
  visible: (studio) => studio.session.state.active.kind === "design",
};
