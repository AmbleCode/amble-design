import { t } from "../../i18n";
import { useStudio } from "../../state/studio-context";
import { IconButton } from "../../ui/controls";
import type { ToolbarAction } from "../registry";

function FullscreenControl() {
  const { session } = useStudio();
  return (
    <IconButton
      tone="toolbar"
      icon={session.state.fullscreen ? "Minimize" : "Maximize"}
      selected={session.state.fullscreen}
      accessibilityLabel={
        session.state.fullscreen ? t("toolbar.exitFullscreen") : t("toolbar.fullscreen")
      }
      onPress={session.toggleFullscreen}
    />
  );
}

export const fullscreenAction: ToolbarAction = {
  id: "fullscreen",
  slot: "right",
  order: 20,
  Component: FullscreenControl,
  visible: (studio) => studio.session.state.active.kind === "design",
  overflow: (studio) => [
    {
      id: "fullscreen",
      label: studio.session.state.fullscreen
        ? t("toolbar.exitFullscreen")
        : t("toolbar.fullscreen"),
      onPress: studio.session.toggleFullscreen,
    },
  ],
};
