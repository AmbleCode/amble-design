import { t } from "../../i18n";
import { VIEWPORTS, viewportDefinition } from "../../preview/viewport";
import { useStudio, type StudioApi } from "../../state/studio-context";
import { Menu, type MenuEntry } from "../../ui/controls";
import type { ToolbarAction } from "../registry";

function viewportEntries(studio: StudioApi): MenuEntry[] {
  const { session } = studio;
  return VIEWPORTS.map((viewport) => ({
    id: `viewport-${viewport.id}`,
    label: t(`viewport.${viewport.id}`),
    selected: session.state.viewport === viewport.id,
    onPress: () => session.setViewport(viewport.id),
  }));
}

function ViewportControl() {
  const studio = useStudio();
  const current = viewportDefinition(studio.session.state.viewport);
  return (
    <Menu
      tone="toolbar"
      glyph="▭"
      label={t(`viewport.${current.id}`)}
      entries={viewportEntries(studio)}
    />
  );
}

export const viewportAction: ToolbarAction = {
  id: "viewport",
  slot: "center",
  order: 10,
  Component: ViewportControl,
  visible: (studio) =>
    studio.session.state.mode === "preview" && studio.session.state.active.kind === "design",
  overflow: (studio) => viewportEntries(studio),
};
