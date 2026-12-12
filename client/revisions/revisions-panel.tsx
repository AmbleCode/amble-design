import { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import type { DesignRevisionInfo } from "../../shared/design";
import { t } from "../i18n";
import type { StudioPanel } from "../panels/registry";
import { useStudio } from "../state/studio-context";
import { Button, ListRow, PanelSection } from "../ui/controls";
import { SPACE } from "../ui/tokens";
import { formatBytes, formatRevisionTime, revisionOrigin } from "./revision-format";
import { useRestoreRevision, useRevisionList } from "./use-revisions";

function RevisionRow({
  info,
  viewing,
  confirming,
  busy,
  onPreview,
  onDiff,
  onRestore,
  onCancel,
}: {
  info: DesignRevisionInfo;
  viewing: "preview" | "diff" | null;
  confirming: boolean;
  busy: boolean;
  onPreview(): void;
  onDiff(): void;
  onRestore(): void;
  onCancel(): void;
}) {
  const { styles } = useStudio();
  const origin = revisionOrigin(info);
  const meta = `${formatRevisionTime(info.at)} · ${formatBytes(info.bytes)}${origin ? ` · ${origin}` : ""}`;
  const isCurrent = info.current;
  const trailing = useMemo(
    () => (isCurrent ? <Text style={styles.caption}>{t("revisions.current")}</Text> : null),
    [isCurrent, styles.caption],
  );
  return (
    <View accessibilityLabel={t("revisions.row", { revision: info.revision })}>
      <ListRow
        title={`r${info.revision}`}
        meta={meta}
        selected={viewing !== null}
        trailing={trailing}
      />
      <View style={[styles.wrap, { paddingHorizontal: SPACE.lg, paddingBottom: SPACE.sm }]}>
        <Button
          label={t("revisions.preview")}
          accessibilityLabel={t("revisions.previewRevision", { revision: info.revision })}
          variant={viewing === "preview" ? "primary" : "default"}
          onPress={onPreview}
        />
        {!info.current ? (
          <Button
            label={t("revisions.diff")}
            accessibilityLabel={t("revisions.diffRevision", { revision: info.revision })}
            variant={viewing === "diff" ? "primary" : "default"}
            onPress={onDiff}
          />
        ) : null}
        {!info.current ? (
          confirming ? (
            <>
              <Button
                label={t("revisions.restore.confirm")}
                accessibilityLabel={t("revisions.restore.confirmRevision", {
                  revision: info.revision,
                })}
                variant="primary"
                disabled={busy}
                onPress={onRestore}
              />
              <Button label={t("revisions.restore.cancel")} variant="ghost" onPress={onCancel} />
            </>
          ) : (
            <Button
              label={t("revisions.restore")}
              accessibilityLabel={t("revisions.restoreRevision", { revision: info.revision })}
              disabled={busy}
              onPress={onRestore}
            />
          )
        ) : null}
      </View>
    </View>
  );
}

/** Side panel listing the stored revisions of the open design. */
function RevisionsPanel() {
  const { styles, session, draft, platform } = useStudio();
  const list = useRevisionList();
  const restore = useRestoreRevision();
  const [confirm, setConfirm] = useState<number | null>(null);
  const view = session.state.revisionView;

  if (list.isError) {
    return (
      <View style={{ padding: SPACE.md, gap: SPACE.sm }}>
        <Text style={styles.danger}>
          {list.error instanceof Error ? list.error.message : t("revisions.listFailed")}
        </Text>
        <View style={styles.row}>
          <Button label={t("common.retry")} onPress={() => void list.refetch()} />
        </View>
      </View>
    );
  }
  if (!list.data) {
    return (
      <View style={{ padding: SPACE.md }}>
        <Text style={styles.notice}>{t("revisions.loading")}</Text>
      </View>
    );
  }

  const revisions = list.data.revisions;
  const doRestore = (info: DesignRevisionInfo) => {
    // Restoring replaces the on-screen source, so unsaved edits get one explicit confirmation.
    if (draft.dirty && confirm !== info.revision) {
      setConfirm(info.revision);
      return;
    }
    setConfirm(null);
    void restore.restore(info.revision);
  };

  return (
    <ScrollView contentContainerStyle={{ paddingVertical: SPACE.sm, gap: SPACE.sm }}>
      <View style={{ paddingHorizontal: SPACE.lg, gap: SPACE.sm }}>
        <Text style={styles.notice}>
          {revisions.length === 1
            ? t("revisions.summary.one", { retained: list.data.retained })
            : t("revisions.summary", { count: revisions.length, retained: list.data.retained })}
        </Text>
        <Text style={styles.caption}>{t("revisions.restoreNote")}</Text>
        {platform !== "web" ? (
          <Text style={styles.notice}>{t("revisions.previewWebOnly")}</Text>
        ) : null}
        {draft.dirty ? <Text style={styles.notice}>{t("revisions.unsaved")}</Text> : null}
        {restore.error ? <Text style={styles.danger}>{restore.error}</Text> : null}
      </View>
      <PanelSection title={t("panels.revisions.list")}>
        {revisions.map((info) => (
          <RevisionRow
            key={info.revision}
            info={info}
            viewing={view?.revision === info.revision ? view.mode : null}
            confirming={confirm === info.revision}
            busy={restore.pending}
            onPreview={() =>
              session.viewRevision({ revision: info.revision, mode: "preview", base: null })
            }
            onDiff={() =>
              session.viewRevision({ revision: info.revision, mode: "diff", base: null })
            }
            onRestore={() => doRestore(info)}
            onCancel={() => setConfirm(null)}
          />
        ))}
      </PanelSection>
    </ScrollView>
  );
}

export const revisionsPanel: StudioPanel = {
  id: "revisions",
  title: () => t("revisions.title"),
  order: 300,
  available: (studio) => studio.session.state.active.kind === "design",
  Component: RevisionsPanel,
};
