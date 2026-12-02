import { View } from "react-native";
import { t } from "../../i18n";
import { stepZoom, zoomLabel, type Zoom } from "../../preview/viewport";
import { useStudio, type StudioApi } from "../../state/studio-context";
import { Button, IconButton, type MenuEntry } from "../../ui/controls";
import type { ToolbarAction } from "../registry";

function nextZoom(zoom: Zoom, direction: 1 | -1): number {
  return stepZoom(zoom === "fit" ? 100 : zoom, direction);
}

function ZoomControl() {
  const { session, styles } = useStudio();
  const zoom = session.state.zoom;
  return (
    <View style={[styles.row, { gap: 2 }]}>
      <IconButton
        icon="Minus"
        tone="toolbar"
        accessibilityLabel={t("zoom.out")}
        onPress={() => session.setZoom(nextZoom(zoom, -1))}
      />
      <Button
        label={zoomLabel(zoom)}
        accessibilityLabel={t("zoom.reset")}
        variant="toolbar"
        onPress={() => session.setZoom("fit")}
      />
      <IconButton
        icon="Plus"
        tone="toolbar"
        accessibilityLabel={t("zoom.in")}
        onPress={() => session.setZoom(nextZoom(zoom, 1))}
      />
    </View>
  );
}

function zoomEntries(studio: StudioApi): MenuEntry[] {
  const { session } = studio;
  const zoom = session.state.zoom;
  return [
    { id: "zoom-in", label: t("zoom.in"), onPress: () => session.setZoom(nextZoom(zoom, 1)) },
    { id: "zoom-out", label: t("zoom.out"), onPress: () => session.setZoom(nextZoom(zoom, -1)) },
    {
      id: "zoom-fit",
      label: t("zoom.fit"),
      selected: zoom === "fit",
      onPress: () => session.setZoom("fit"),
    },
  ];
}

export const zoomAction: ToolbarAction = {
  id: "zoom",
  slot: "center",
  order: 20,
  Component: ZoomControl,
  visible: (studio) =>
    studio.session.state.mode === "preview" && studio.session.state.active.kind === "design",
  overflow: zoomEntries,
};
