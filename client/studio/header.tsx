import { Text, View } from "react-native";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { TabStrip } from "./tab-strip";
import { Button, IconButton } from "../ui/controls";
import { RADIUS } from "../ui/tokens";

/** Workspace summary and history. Status messages live in the studio status bar. */
export function StudioHeader() {
  const { styles, compact, short, data, session, actions, workspaceName } = useStudio();
  const count = data.artifacts.length;
  const { active } = session.state;
  // Loading or failed reads know nothing about the count; do not claim there are no designs.
  const unknown = data.snapshotQuery.isPending || (data.snapshotQuery.isError && !data.snapshot);

  if (compact && active.kind !== "gallery") {
    // A phone has no tab strip: one bar goes back to the gallery.
    const title =
      active.kind === "design"
        ? (data.artifacts.find((artifact) => artifact.id === active.id)?.title ?? "")
        : (session.state.kit?.name ?? "");
    return (
      <View
        style={[
          styles.topbar,
          { paddingHorizontal: 12, paddingVertical: short ? 0 : 8 },
          short ? { minHeight: 44 } : null,
        ]}
      >
        <Button
          accessibilityLabel={t("header.back")}
          label={t("tabs.gallery")}
          variant="toolbar"
          onPress={session.showGallery}
        />
        <Text style={[styles.title, { flex: 1 }]} numberOfLines={1}>
          {title}
        </Text>
      </View>
    );
  }

  return (
    <View style={{ position: "relative", zIndex: 30 }}>
      <View
        style={[
          styles.topbar,
          {
            flexWrap: compact ? "wrap" : "nowrap",
            minHeight: compact ? 48 : 40,
            paddingHorizontal: 12,
            gap: 8,
            position: "relative",
            zIndex: 20,
          },
        ]}
      >
        <View
          style={{ flex: compact ? 1 : undefined, width: compact ? undefined : 184, minWidth: 0 }}
        >
          <Text numberOfLines={1} style={styles.title}>
            {t("header.title")}
          </Text>
          <Text numberOfLines={1} style={styles.caption}>
            {unknown
              ? workspaceName
              : count === 0
                ? t("header.empty", { workspace: workspaceName })
                : t("header.count", { count, workspace: workspaceName })}
          </Text>
        </View>
        {!compact ? (
          <View style={{ flex: 1, minWidth: 0 }}>
            <TabStrip embedded />
          </View>
        ) : null}
        <View
          style={[
            styles.row,
            {
              gap: 2,
              padding: 2,
              borderRadius: RADIUS.md,
              backgroundColor: styles.tints.surfaceHover,
            },
          ]}
        >
          <IconButton
            icon="Undo2"
            accessibilityLabel={t("header.undo")}
            tone="toolbar"
            disabled={Boolean(actions.busy) || !data.snapshot?.canUndo}
            onPress={actions.undo}
          />
          <IconButton
            icon="Redo2"
            accessibilityLabel={t("header.redo")}
            tone="toolbar"
            disabled={Boolean(actions.busy) || !data.snapshot?.canRedo}
            onPress={actions.redo}
          />
        </View>
      </View>
    </View>
  );
}

/** Busy, error and notice messages in one place. */
export function StatusLine() {
  const { styles, actions, data } = useStudio();
  return (
    <>
      {actions.error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.danger, { flexShrink: 1 }]}>
          {actions.error}
        </Text>
      ) : null}
      {actions.busy ? <Text style={styles.notice}>{actions.busy}…</Text> : null}
      {data.snapshotQuery.isError && data.snapshot ? (
        <Text style={styles.notice}>{t("status.refreshFailed")}</Text>
      ) : null}
    </>
  );
}
