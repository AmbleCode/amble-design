import { t } from "../../i18n";
import { useStudio, type StudioApi } from "../../state/studio-context";
import { IconButton } from "../../ui/controls";
import type { ToolbarAction } from "../registry";

function toggle(studio: StudioApi): void {
  studio.session.setBreakpoints(!studio.session.state.breakpoints);
}

function BreakpointsToggle() {
  const studio = useStudio();
  return (
    <IconButton
      icon="Columns3"
      accessibilityLabel={t("breakpoints.toolbar")}
      tone="toolbar"
      selected={studio.session.state.breakpoints}
      onPress={() => toggle(studio)}
    />
  );
}

/** Desktop, tablet and mobile side by side. Preview mode on the web only. */
export const breakpointsAction: ToolbarAction = {
  id: "breakpoints",
  slot: "center",
  order: 15,
  Component: BreakpointsToggle,
  visible: (studio) =>
    studio.platform === "web" &&
    studio.session.state.active.kind === "design" &&
    studio.session.state.mode === "preview",
  overflow: (studio) => [
    {
      id: "breakpoints",
      label: t("breakpoints.toolbar"),
      selected: studio.session.state.breakpoints,
      onPress: () => toggle(studio),
    },
  ],
};
