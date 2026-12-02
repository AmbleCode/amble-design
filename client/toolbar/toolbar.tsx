import { Fragment, useCallback, useState, type ReactNode } from "react";
import { View, type LayoutChangeEvent } from "react-native";
import { t } from "../i18n";
import { useStudio, type StudioApi } from "../state/studio-context";
import { Divider, Menu, type MenuEntry } from "../ui/controls";
import { ViewportMenuContext } from "../ui/menu-surface";
import { LAYOUT, SPACE } from "../ui/tokens";
import {
  ESTIMATED_MORE_WIDTH,
  PINNED_ACTION_IDS,
  estimatedActionWidth,
  fitToolbar,
  type ToolbarFitItem,
} from "./fit";
import { toolbarActions, type ToolbarAction } from "./registry";

function Slot({ actions }: { actions: ToolbarAction[] }) {
  const { styles } = useStudio();
  if (actions.length === 0) return null;
  return (
    <View style={[styles.row, { flexWrap: "nowrap", flexShrink: 0, minWidth: 0, gap: SPACE.xs }]}>
      {actions.map((action) => (
        <action.Component key={action.id} />
      ))}
    </View>
  );
}

function overflowEntries(studio: StudioApi, actions: ToolbarAction[]): MenuEntry[] {
  return actions.flatMap((action) =>
    action.compactInline ? [] : [...(action.overflow?.(studio) ?? [])],
  );
}

/**
 * The stage toolbar. Wide layouts show every action that fits, in groups, and move the
 * lowest-priority rest into a labelled More menu; compact layouts keep the actions marked
 * `compactInline` and move the rest into one More menu.
 */
export function StudioToolbar() {
  const studio = useStudio();
  const { compact } = studio;
  const actions = toolbarActions(studio);

  if (compact) {
    const frame = {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: SPACE.xs,
      minWidth: 0,
      width: "100%" as const,
      paddingHorizontal: SPACE.sm,
      paddingVertical: studio.short ? 0 : 8,
      borderBottomWidth: 1,
      borderBottomColor: studio.theme.colors.border,
      backgroundColor: studio.theme.colors.surface1,
      // Above the stage so open menus and their backdrop cover the preview iframe.
      zIndex: 10,
      position: "relative" as const,
    };
    const inline = actions.filter((action) => action.compactInline);
    const entries = overflowEntries(studio, actions);
    return (
      <View style={frame}>
        <Slot actions={inline.filter((action) => action.slot === "left")} />
        <View style={{ flex: 1 }} />
        <Slot actions={inline.filter((action) => action.slot !== "left")} />
        {entries.length > 0 ? (
          // Viewport-anchored, like the wide bar: an absolute menu is clipped by the stage and
          // its last entries slip under the footer on a phone-height window.
          <ViewportMenuContext.Provider value>
            <Menu label={t("toolbar.more")} entries={entries} align="right" />
          </ViewportMenuContext.Provider>
        ) : null}
      </View>
    );
  }

  return <WideToolbar actions={actions} studio={studio} />;
}

/** Pill padding and border, plus the gaps around the spacer; subtracted from the measured width. */
const PILL_CHROME = SPACE.xs * 2 + 2 + SPACE.xs * 2;
/** A divider is 1px wide and sits between two pill gaps. */
const SEPARATOR = 1 + SPACE.xxs * 2;

function groupKey(action: ToolbarAction): string {
  if (PINNED_ACTION_IDS.includes(action.id)) return "pinned";
  if (action.id === "panels") return "panels";
  return action.slot;
}

/** Reports the natural width of one action so the fit uses the real size, not a guess. */
function Measured({
  id,
  onWidth,
  children,
}: {
  id: string;
  onWidth(id: string, width: number): void;
  children: ReactNode;
}) {
  return (
    <View
      onLayout={(event: LayoutChangeEvent) => onWidth(id, event.nativeEvent.layout.width)}
      style={{ flexShrink: 0 }}
    >
      {children}
    </View>
  );
}

/**
 * The wide bar measures the room it has and moves the lowest-priority actions into a labelled
 * More menu instead of clipping. Export and Save are pinned and always stay in the bar.
 */
function WideToolbar({ actions, studio }: { actions: ToolbarAction[]; studio: StudioApi }) {
  const { styles } = studio;
  const [available, setAvailable] = useState<number | null>(null);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const onWidth = useCallback((id: string, width: number) => {
    setWidths((previous) =>
      Math.abs((previous[id] ?? -1) - width) < 1 ? previous : { ...previous, [id]: width },
    );
  }, []);
  const onPillLayout = useCallback((event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    setAvailable((previous) =>
      previous !== null && Math.abs(previous - width) < 1 ? previous : width,
    );
  }, []);

  // The probe draws nothing, so it takes no room and never moves.
  const probes = actions.filter((action) => action.id === "export-probe");
  const regular = actions.filter((action) => action.id !== "export-probe");
  const entriesById = new Map<string, readonly MenuEntry[]>(
    regular.map((action) => [action.id, action.overflow?.(studio) ?? []]),
  );
  const items: ToolbarFitItem[] = regular.map((action) => ({
    id: action.id,
    group: groupKey(action),
    width: widths[action.id] ?? estimatedActionWidth(action.id),
    droppable:
      !PINNED_ACTION_IDS.includes(action.id) && (entriesById.get(action.id)?.length ?? 0) > 0,
  }));
  const fit = fitToolbar(items, available === null ? null : available - PILL_CHROME, {
    moreWidth: widths.more ?? ESTIMATED_MORE_WIDTH,
    gap: SPACE.xs,
    separator: SEPARATOR,
  });
  const dropped = new Set(fit.dropped);
  const inline = regular.filter((action) => !dropped.has(action.id));
  const moreEntries = regular
    .filter((action) => dropped.has(action.id))
    .flatMap((action) => [...(entriesById.get(action.id) ?? [])]);

  const pinned = inline.filter((action) => PINNED_ACTION_IDS.includes(action.id));
  const groups = [
    inline.filter((action) => action.slot === "left"),
    inline.filter((action) => action.slot === "center"),
    inline.filter((action) => action.id === "panels"),
    inline.filter(
      (action) => action.slot === "right" && !["panels", ...PINNED_ACTION_IDS].includes(action.id),
    ),
  ].filter((group) => group.length > 0);
  const renderGroup = (group: ToolbarAction[]) => (
    <View style={[styles.row, { flexWrap: "nowrap", flexShrink: 0, minWidth: 0, gap: SPACE.xs }]}>
      {group.map((action) => (
        <Measured key={action.id} id={action.id} onWidth={onWidth}>
          <action.Component />
        </Measured>
      ))}
    </View>
  );
  // Tabs with no actions (a design-system kit) get no empty pill; probes still mount.
  if (inline.length === 0 && moreEntries.length === 0) {
    return probes.length > 0 ? (
      <View style={{ width: 0, height: 0, overflow: "hidden" }}>
        {probes.map((action) => (
          <action.Component key={action.id} />
        ))}
      </View>
    ) : null;
  }
  return (
    <View
      onLayout={onPillLayout}
      style={[
        styles.toolbarPill,
        {
          position: "relative",
          zIndex: 10,
          margin: studio.short ? 0 : LAYOUT.toolbarInset,
          flexWrap: "nowrap",
          minWidth: 0,
          gap: SPACE.xxs,
          padding: studio.short ? 0 : SPACE.xs,
        },
      ]}
    >
      {/* Viewport-anchored menus escape the stage iframe and any clipping ancestor. */}
      <ViewportMenuContext.Provider value>
        {groups.map((group, index) => (
          <Fragment key={group[0].id}>
            {index > 0 ? <Divider vertical /> : null}
            {renderGroup(group)}
          </Fragment>
        ))}
        {moreEntries.length > 0 ? (
          <>
            {groups.length > 0 ? <Divider vertical /> : null}
            <Measured id="more" onWidth={onWidth}>
              <Menu tone="toolbar" label={t("toolbar.more")} entries={moreEntries} align="right" />
            </Measured>
          </>
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }} />
        {pinned.length > 0 ? (
          <>
            <Divider vertical />
            {renderGroup(pinned)}
          </>
        ) : null}
        {probes.map((action) => (
          <action.Component key={action.id} />
        ))}
      </ViewportMenuContext.Provider>
    </View>
  );
}
