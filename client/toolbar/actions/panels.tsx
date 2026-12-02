import { View } from "react-native";
import { availablePanels } from "../../panels/registry";
import { useStudio, type StudioApi } from "../../state/studio-context";
import { IconButton, type MenuEntry } from "../../ui/controls";
import type { ToolbarAction } from "../registry";

const PANEL_ICONS: Record<string, string> = {
  comments: "MessageSquare",
  edit: "MousePointer2",
  tweaks: "SlidersHorizontal",
  system: "Palette",
  revisions: "History",
  variants: "GitBranch",
  a11y: "Accessibility",
};

/** One toggle per registered side panel. Renders nothing while no panel is registered. */
function PanelToggles() {
  const studio = useStudio();
  const panels = availablePanels(studio);
  if (panels.length === 0) return null;
  return (
    <View style={[studio.styles.row, { flexWrap: "nowrap", minWidth: 0, gap: 2 }]}>
      {panels.map((panel) => (
        <IconButton
          key={panel.id}
          accessibilityLabel={panel.title()}
          tone="toolbar"
          icon={PANEL_ICONS[panel.id] ?? "PanelRight"}
          selected={studio.session.state.sidePanel === panel.id}
          onPress={() =>
            studio.session.setSidePanel(
              studio.session.state.sidePanel === panel.id ? null : panel.id,
            )
          }
        />
      ))}
    </View>
  );
}

function panelEntries(studio: StudioApi): MenuEntry[] {
  return availablePanels(studio).map((panel) => ({
    id: `panel-${panel.id}`,
    label: panel.title(),
    selected: studio.session.state.sidePanel === panel.id,
    onPress: () =>
      studio.session.setSidePanel(studio.session.state.sidePanel === panel.id ? null : panel.id),
  }));
}

export const panelsAction: ToolbarAction = {
  id: "panels",
  slot: "right",
  order: 10,
  Component: PanelToggles,
  visible: (studio) => studio.session.state.active.kind === "design",
  overflow: panelEntries,
};
