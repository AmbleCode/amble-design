import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { Button, Field } from "../ui/controls";

/** Rename, delete and stored metadata for the open design. */
export function MetaFooter({ hidden = false }: { hidden?: boolean }) {
  const studio = useStudio();
  const { data, draft, actions, styles } = studio;
  // A low phone studio has the width for one row and not the height for two.
  const compact = studio.compact && !studio.short;
  const { document } = data;
  const title = document?.artifact.title;
  const [renameTo, setRenameTo] = useState("");
  const [confirming, setConfirming] = useState(false);
  const artifactId = document?.artifact.id;

  useEffect(() => {
    if (title !== undefined) setRenameTo(title);
  }, [title]);
  useEffect(() => setConfirming(false), [artifactId]);

  if (!document) return null;
  const busy = Boolean(actions.busy);
  const meta = draft.dirty
    ? t("meta.unsaved")
    : t("meta.stored", {
        id: document.artifact.id,
        revision: document.artifact.revision,
        bytes: document.artifact.bytes,
      });
  return (
    <View
      style={[
        compact
          ? { width: "100%", minWidth: 0, gap: 4 }
          : [styles.row, { flex: 1, minWidth: 0, minHeight: 32 }],
        hidden ? { display: "none" } : null,
      ]}
    >
      <Text
        style={[
          styles.caption,
          compact
            ? { width: "100%", flexShrink: 1, minWidth: 0 }
            : { flex: 1, flexShrink: 1, minWidth: 0 },
        ]}
        numberOfLines={1}
      >
        {meta}
      </Text>
      <View
        style={[
          styles.row,
          { minWidth: 0, flexShrink: 0 },
          compact ? { width: "100%", flexWrap: "wrap" } : null,
        ]}
      >
        <Field
          accessibilityLabel={t("meta.rename")}
          value={renameTo}
          onChangeText={setRenameTo}
          style={{
            width: compact ? undefined : 144,
            flex: compact ? 1 : undefined,
            minWidth: compact ? 64 : 0,
            flexShrink: 1,
            minHeight: compact ? 44 : 28,
            height: compact ? 44 : 28,
            borderWidth: 0,
            paddingHorizontal: 8,
            paddingVertical: 4,
            backgroundColor: styles.chrome.backgroundColor,
          }}
        />
        <Button
          label={t("meta.renameButton")}
          variant="ghost"
          disabled={busy || renameTo.trim() === document.artifact.title || !renameTo.trim()}
          onPress={() => actions.rename(renameTo)}
        />
        {confirming ? (
          <>
            <Button label={t("meta.confirmDelete")} variant="ghost" onPress={actions.remove} />
            <Button label={t("meta.cancel")} variant="ghost" onPress={() => setConfirming(false)} />
          </>
        ) : (
          <Button
            label={t("meta.delete")}
            variant="ghost"
            disabled={busy}
            onPress={() => setConfirming(true)}
          />
        )}
      </View>
    </View>
  );
}
