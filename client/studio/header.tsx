import { Text, View } from "react-native";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { Button, IconButton } from "../ui/controls";

/** Back to the Design interface, what is open, and the shared undo history. */
export function ToolsHeader({ onBack }: { onBack(): void }) {
  const { styles, short, data, session, actions } = useStudio();
  const { active, kit } = session.state;
  const title =
    active.kind === "design"
      ? (data.artifacts.find((artifact) => artifact.id === active.id)?.title ?? "")
      : active.kind === "kit"
        ? (kit?.name ?? "")
        : t("header.tools");
  return (
    <View
      style={[
        styles.topbar,
        { paddingHorizontal: 12, paddingVertical: short ? 0 : 6, gap: 8 },
        short ? { minHeight: 44 } : null,
      ]}
    >
      <Button
        accessibilityLabel={t("header.back")}
        label={t("header.backShort")}
        variant="toolbar"
        onPress={onBack}
      />
      <Text style={[styles.title, { flex: 1, minWidth: 0 }]} numberOfLines={1}>
        {title}
      </Text>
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
