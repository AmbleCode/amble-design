import { Text, View } from "react-native";
import { useStudio } from "../state/studio-context";
import { IconButton } from "../ui/controls";
import { LAYOUT, RADIUS, SPACE } from "../ui/tokens";
import { overlayDockWidth } from "./dock-layout";
import { availablePanels } from "./registry";
import { t } from "../i18n";

/**
 * The toolbar selects the panel; this dock owns only its title, close action and content.
 * `overlay` floats the dock over the stage as a drawer (wide layouts without room for both);
 * `containerWidth` is the width of stage plus dock, used to keep the drawer inside the stage.
 */
export function SidePanelHost({
  overlay = false,
  sheet = false,
  containerWidth = null,
}: {
  overlay?: boolean;
  /** A bottom sheet under the stage (phones held upright and narrow panes). */
  sheet?: boolean;
  containerWidth?: number | null;
}) {
  const studio = useStudio();
  const { styles, theme, session, short } = studio;
  const panel = availablePanels(studio).find(
    (candidate) => candidate.id === session.state.sidePanel,
  );
  if (!panel) return null;
  return (
    <View
      accessibilityLabel={panel.title()}
      style={[
        styles.dock,
        sheet
          ? {
              width: "100%",
              height: `${LAYOUT.compactSheetRatio * 100}%`,
              borderLeftWidth: 0,
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
              borderTopLeftRadius: RADIUS.xl,
              borderTopRightRadius: RADIUS.xl,
              overflow: "hidden",
            }
          : overlay
            ? {
                // A floating frosted card inset from the stage edge, like OpenDesign's floating layers.
                ...styles.glass,
                position: "absolute",
                top: short ? 0 : SPACE.sm,
                right: short ? 0 : SPACE.sm,
                bottom: short ? 0 : SPACE.sm,
                // Above the stage, below the toolbar's menus (the studio isolates this stack).
                zIndex: 2,
                width: overlayDockWidth(containerWidth, SPACE.lg + SPACE.sm),
                borderRadius: RADIUS.xl,
                overflow: "hidden",
              }
            : null,
      ]}
    >
      {sheet ? <View pointerEvents="none" style={styles.sheetHandle} /> : null}
      <View style={[styles.dockHeader, short ? { paddingVertical: 0 } : null]}>
        <Text style={[styles.title, { flex: 1, minWidth: 0 }]} numberOfLines={1}>
          {panel.title()}
        </Text>
        <IconButton
          icon="X"
          accessibilityLabel={t("panel.close")}
          onPress={() => session.setSidePanel(null)}
          tone="toolbar"
        />
      </View>
      <View style={{ flex: 1, minHeight: 0 }}>
        <panel.Component />
      </View>
    </View>
  );
}
