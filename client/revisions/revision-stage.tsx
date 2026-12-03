import { useState } from "react";
import { Text, View } from "react-native";
import { PreviewStage } from "../preview/preview-stage";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { Button, Menu, Segmented } from "../ui/controls";
import { DiffView } from "./diff-view";
import { diffBases, formatBytes, formatRevisionTime, orderedPair } from "./revision-format";
import { useRestoreRevision, useRevisionDocument, useRevisionList } from "./use-revisions";

/**
 * The stage while an earlier revision is being viewed: a read-only preview or a line diff against
 * the current revision (or another one), with Restore. The live design and its draft are untouched.
 */
export function RevisionStage() {
  const { styles, theme, data, draft, session } = useStudio();
  const view = session.state.revisionView;
  const list = useRevisionList();
  const restore = useRestoreRevision();
  const [confirming, setConfirming] = useState(false);
  const selected = useRevisionDocument(view?.revision ?? null);
  const currentRevision =
    list.data?.currentRevision ??
    data.artifacts.find((artifact) => artifact.id === session.activeDesignId)?.revision ??
    0;
  const diffing = view?.mode === "diff";
  const baseRevision = view ? (view.base ?? currentRevision) : currentRevision;
  const base = useRevisionDocument(diffing ? baseRevision : null);
  if (!view) return null;

  const isCurrent = view.revision === currentRevision;
  const info = list.data?.revisions.find((item) => item.revision === view.revision);
  const { viewport, zoom } = session.state;
  const title = data.document?.artifact.title ?? "";
  const pair = orderedPair(view.revision, view.base, currentRevision);
  const failed = selected.isError || (diffing && base.isError);
  const ready = Boolean(selected.data) && (!diffing || Boolean(base.data));

  const oldHtml = pair.older === view.revision ? selected.data?.html : base.data?.html;
  const newHtml = pair.newer === view.revision ? selected.data?.html : base.data?.html;

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <View
        // Above the preview or diff below it, so the compare menu is not covered.
        style={[
          styles.banner,
          { margin: 12, marginBottom: 8, flexWrap: "wrap", position: "relative", zIndex: 20 },
        ]}
      >
        <View style={{ flex: 1, minWidth: 160, gap: 2 }}>
          <Text style={styles.buttonText}>
            {isCurrent
              ? t("revisions.viewing.current", { revision: view.revision })
              : t("revisions.viewing", { revision: view.revision })}
          </Text>
          {info ? (
            <Text style={styles.caption}>
              {formatRevisionTime(info.at)} · {formatBytes(info.bytes)}
            </Text>
          ) : null}
        </View>
        <Segmented
          value={view.mode}
          onChange={(mode) => session.viewRevision({ ...view, mode })}
          options={[
            { value: "preview", label: t("revisions.mode.preview") },
            { value: "diff", label: t("revisions.mode.diff") },
          ]}
        />
        {diffing && list.data ? (
          <Menu
            label={t("revisions.diff.against", {
              base:
                view.base === null
                  ? t("revisions.diff.current")
                  : t("revisions.diff.revision", { revision: view.base }),
            })}
            entries={diffBases(list.data.revisions, view.revision).map((option) => ({
              id: `base-${option.revision ?? "current"}`,
              label: option.label,
              selected: option.revision === view.base,
              onPress: () => session.viewRevision({ ...view, base: option.revision }),
            }))}
          />
        ) : null}
        {!isCurrent ? (
          confirming ? (
            <>
              <Button
                label={t("revisions.restore.confirm")}
                variant="primary"
                disabled={restore.pending}
                onPress={() => void restore.restore(view.revision)}
              />
              <Button
                label={t("revisions.restore.cancel")}
                variant="ghost"
                onPress={() => setConfirming(false)}
              />
            </>
          ) : (
            <Button
              label={t("revisions.restore")}
              variant="primary"
              disabled={restore.pending}
              onPress={() =>
                draft.dirty ? setConfirming(true) : void restore.restore(view.revision)
              }
            />
          )
        ) : null}
        <Button label={t("revisions.close")} variant="ghost" onPress={session.closeRevision} />
      </View>
      {confirming ? (
        <Text
          style={[
            styles.notice,
            { marginHorizontal: 12, marginBottom: 6, color: theme.colors.statusWarning },
          ]}
        >
          {t("revisions.restore.unsaved")}
        </Text>
      ) : null}
      {restore.error ? (
        <Text style={[styles.danger, { marginHorizontal: 12, marginBottom: 6 }]}>
          {restore.error}
        </Text>
      ) : null}

      {failed ? (
        <View style={{ padding: 16 }}>
          <Text style={styles.danger}>{t("revisions.readFailed")}</Text>
        </View>
      ) : !ready ? (
        <View style={{ padding: 16 }}>
          <Text style={styles.notice}>{t("revisions.loading")}</Text>
        </View>
      ) : diffing ? (
        <DiffView oldText={oldHtml ?? ""} newText={newHtml ?? ""} />
      ) : (
        <PreviewStage
          html={selected.data!.html}
          title={t("revisions.previewTitle", { title, revision: view.revision })}
          viewport={viewport}
          zoom={zoom}
        />
      )}
    </View>
  );
}
