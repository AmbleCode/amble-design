import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { usePaseo, useWorkspaces, type PluginScreenProps } from "@amble/plugin/client";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Icon } from "@amble/plugin/client/react-native";
import { Button, Chip, Eyebrow, Field, ListRow } from "./ui/controls";
import { useStudioStyles } from "./ui/styles";
import { SHORT_STUDIO_HEIGHT, usePanelSize, useTouch } from "./ui/size";
import { LAYOUT, SPACE } from "./ui/tokens";
import { UiContext, useUi } from "./ui/ui-context";
import {
  matchWorkspaces,
  pickInitialWorkspace,
  selectableWorkspaces,
} from "../shared/workspace-picker";
import { t } from "./i18n";
import { DesignApp } from "./codesign/design-app";

/** Survives leaving and reopening the screen; it is not a saved preference. */
let rememberedWorkspaceId: string | null = null;

/**
 * Full navigation destination. The workspace panel stays available for editing
 * inside a workspace; this screen opens Design from the sidebar, picks the
 * target workspace and hosts the same interface.
 */
/** Below this screen width, or on a low screen, the workspace rail becomes a chip row. */
const RAIL_MIN_SCREEN_WIDTH = 840;

export function DesignScreen(props: PluginScreenProps) {
  const styles = useStudioStyles(props.theme);
  const coarse = useTouch();
  // A native app is driven by a finger even where there is no media query to ask.
  const touch = coarse || props.layout.platform !== "web";
  const value = useMemo(
    () => ({
      styles,
      theme: props.theme,
      compact: props.layout.compact,
      touch,
      platform: props.layout.platform,
    }),
    [styles, props.theme, props.layout.compact, props.layout.platform, touch],
  );
  return (
    <UiContext.Provider value={value}>
      <WorkspaceScreen {...props} />
    </UiContext.Provider>
  );
}

function WorkspaceSearch({ value, onChange }: { value: string; onChange(value: string): void }) {
  const { styles, theme } = useUi();
  return (
    <View style={[styles.field, styles.row, { paddingVertical: 0 }]}>
      <Icon name="Search" size={16} color={theme.colors.foregroundMuted} />
      <Field
        accessibilityLabel={t("screen.find")}
        placeholder={t("screen.find")}
        value={value}
        onChangeText={onChange}
        style={{ flex: 1, minWidth: 0, borderWidth: 0, paddingHorizontal: 0 }}
      />
    </View>
  );
}

/** The workspace choice as chips over the studio, folded behind its name on a phone browser. */
function NarrowPicker({
  matches,
  chosen,
  filter,
  onFilter,
  onChoose,
  low,
  collapsible,
}: {
  matches: ReturnType<typeof selectableWorkspaces>;
  chosen: ReturnType<typeof pickInitialWorkspace>;
  filter: string;
  onFilter(value: string): void;
  onChoose(id: string): void;
  low: boolean;
  collapsible: boolean;
}) {
  const { styles, theme } = useUi();
  const [open, setOpen] = useState(false);
  const shown = !collapsible || open;
  return (
    <View style={[styles.chrome, { padding: low ? SPACE.xs : SPACE.md, gap: SPACE.sm }]}>
      {collapsible ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={t("screen.workspaces")}
          onPress={() => setOpen(!open)}
          style={styles.row}
        >
          <Text style={[styles.notice, { flexShrink: 1 }]} numberOfLines={1}>
            {chosen?.name ?? t("screen.workspaces")}
          </Text>
          <Icon name="ChevronDown" size={16} color={theme.colors.foregroundMuted} />
        </Pressable>
      ) : null}
      {shown ? (
        <View style={{ flexDirection: low ? "row" : "column", gap: SPACE.sm }}>
          <View style={low ? { width: 180 } : null}>
            <WorkspaceSearch value={filter} onChange={onFilter} />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flexGrow: low ? 1 : 0, flexShrink: 1 }}
            contentContainerStyle={{ gap: SPACE.sm, alignItems: "center" }}
          >
            {matches.map((entry) => (
              <Chip
                key={entry.id}
                label={entry.name ?? t("panel.workspaceFallback")}
                active={chosen?.id === entry.id}
                onPress={() => {
                  onChoose(entry.id);
                  setOpen(false);
                }}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}
      {shown && matches.length === 0 ? (
        <Text style={styles.notice}>{t("screen.noMatch", { query: filter.trim() })}</Text>
      ) : null}
    </View>
  );
}

function WorkspaceScreen(props: PluginScreenProps) {
  const { styles } = useUi();
  const amble = usePaseo();
  // The app's live list changes the key, so a workspace added or removed while the
  // screen is open is read again instead of waiting for a reload.
  const live = useWorkspaces({ hosts: [props.host.id] });
  const workspaces = useQuery({
    queryKey: ["amble-design-screen", props.host.id, live.map((ref) => ref.id).join()],
    queryFn: () => amble.workspaces.list({}),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

  const entries = useMemo(() => workspaces.data?.entries ?? [], [workspaces.data]);
  const [filter, setFilter] = useState("");
  const [chosenId, setChosenId] = useState<string | null>(props.params.workspaceId ?? null);
  const [size, onLayout] = usePanelSize();

  const chosen = useMemo(
    () => pickInitialWorkspace(entries, chosenId, rememberedWorkspaceId),
    [chosenId, entries],
  );
  const matches = useMemo(
    () => matchWorkspaces(selectableWorkspaces(entries), filter),
    [entries, filter],
  );

  useEffect(() => {
    if (chosen) rememberedWorkspaceId = chosen.id;
  }, [chosen]);

  if (workspaces.isPending) {
    return (
      <View style={styles.screen}>
        <View style={styles.emptyState}>
          <Text style={styles.notice}>{t("screen.loadingWorkspaces")}</Text>
        </View>
      </View>
    );
  }

  if (workspaces.isError) {
    return (
      <View style={styles.screen}>
        <View style={styles.emptyState}>
          <Text style={styles.danger}>
            {workspaces.error instanceof Error
              ? workspaces.error.message
              : t("screen.workspacesFailed")}
          </Text>
          <Button label={t("common.retry")} onPress={() => void workspaces.refetch()} />
        </View>
      </View>
    );
  }

  if (selectableWorkspaces(entries).length === 0) {
    return (
      <View style={styles.screen}>
        <View style={styles.emptyState}>
          <Text style={styles.title}>{t("screen.noWorkspaces.title")}</Text>
          <Text style={styles.notice}>{t("screen.noWorkspaces.body")}</Text>
        </View>
      </View>
    );
  }

  const studio = chosen ? (
    <DesignApp
      key={`${props.host.id}:${chosen.projectId}:${chosen.id}`}
      theme={props.theme}
      layout={props.layout}
      host={props.host}
      workspaceId={chosen.id}
      projectId={chosen.projectId ?? ""}
      workspaceName={chosen.name ?? t("panel.workspaceFallback")}
    />
  ) : (
    <View style={styles.emptyState}>
      <Text style={styles.title}>{t("screen.choose.title")}</Text>
      <Text style={styles.notice}>{t("screen.choose.body")}</Text>
    </View>
  );

  const narrow =
    props.layout.compact ||
    (size !== null && (size.width < RAIL_MIN_SCREEN_WIDTH || size.height < SHORT_STUDIO_HEIGHT));
  const low = size !== null && size.height < SHORT_STUDIO_HEIGHT;

  return (
    <View
      // Its own node: react-native-web does not start observing a reused view.
      key="ready"
      onLayout={onLayout}
      style={[styles.screen, { flexDirection: narrow ? "column" : "row" }]}
    >
      {narrow ? (
        <NarrowPicker
          matches={matches}
          chosen={chosen}
          filter={filter}
          onFilter={setFilter}
          onChoose={setChosenId}
          low={low}
          collapsible={props.layout.compact && props.layout.platform === "web"}
        />
      ) : (
        <View
          style={[
            // The nav rail is a solid panel one step off the canvas, not a raised bar.
            styles.desk,
            {
              width: LAYOUT.railWidth,
              borderRightWidth: 1,
              borderRightColor: props.theme.colors.border,
            },
          ]}
        >
          <View style={{ padding: SPACE.md, gap: SPACE.sm }}>
            <Eyebrow>{t("screen.workspaces")}</Eyebrow>
            <WorkspaceSearch value={filter} onChange={setFilter} />
          </View>
          <ScrollView
            contentContainerStyle={{
              paddingHorizontal: SPACE.sm,
              paddingBottom: SPACE.md,
              gap: SPACE.xxs,
            }}
          >
            {matches.map((entry) => (
              <ListRow
                key={entry.id}
                title={entry.name ?? t("panel.workspaceFallback")}
                meta={entry.projectDisplayName ?? entry.projectId ?? undefined}
                accessibilityLabel={`${entry.name ?? t("panel.workspaceFallback")} ${
                  entry.projectDisplayName ?? entry.projectId
                }`}
                selected={chosen?.id === entry.id}
                onPress={() => setChosenId(entry.id)}
              />
            ))}
            {matches.length === 0 ? (
              <Text style={[styles.notice, { paddingHorizontal: 4, paddingTop: SPACE.sm }]}>
                {t("screen.noMatch", { query: filter.trim() })}
              </Text>
            ) : null}
          </ScrollView>
        </View>
      )}
      <View key="studio" style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
        {studio}
      </View>
    </View>
  );
}
