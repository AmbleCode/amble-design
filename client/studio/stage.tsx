import { Text, View } from "react-native";
import { DeckStage } from "../deck/deck-stage";
import { deckViewOf } from "../deck/use-deck";
import { BreakpointsStage } from "../preview/breakpoints-stage";
import { PreviewStage } from "../preview/preview-stage";
import { RevisionStage } from "../revisions/revision-stage";
import { CompareStage } from "../variants/compare-stage";
import { SourceEditor } from "../source/source-editor";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { Button } from "../ui/controls";

/** The open design: preview or code, with the "changed by an agent" notice above it. */
export function DesignStage() {
  const studio = useStudio();
  const { data, draft, session, styles, platform } = studio;
  const { document, documentQuery } = data;
  const { mode, viewport, zoom, revisionView } = session.state;
  // Stream C: a deck gets the slide stage (preview mode on the web only).
  const deck = mode === "preview" && studio.platform === "web" ? deckViewOf(studio) : null;

  if (documentQuery.isError) {
    return (
      <View style={[styles.section, { margin: 12 }]}>
        <Text style={styles.danger}>
          {documentQuery.error instanceof Error
            ? documentQuery.error.message
            : t("stage.readFailed")}
        </Text>
        <View style={styles.row}>
          <Button label={t("common.retry")} onPress={() => void documentQuery.refetch()} />
        </View>
      </View>
    );
  }
  if (!document) {
    return (
      <View style={{ padding: 16 }}>
        <Text style={styles.notice}>{t("stage.loading")}</Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.desk,
        platform === "web" ? styles.deskGrid : null,
        { flex: 1, minHeight: 0, minWidth: 0 },
      ]}
    >
      {draft.incoming ? (
        <View style={[styles.banner, { margin: 12, marginBottom: 0, flexWrap: "wrap" }]}>
          <Text style={[styles.notice, { flex: 1, minWidth: 120 }]}>
            {t("stage.changedByAgent")}
          </Text>
          <Button label={t("stage.reload")} onPress={draft.reload} />
          <Button label={t("stage.keepMine")} onPress={draft.keepMine} />
        </View>
      ) : null}
      {revisionView ? (
        <RevisionStage />
      ) : mode === "code" ? (
        <SourceEditor />
      ) : session.state.compare && studio.platform === "web" ? (
        <CompareStage ids={session.state.compare} />
      ) : deck ? (
        <DeckStage deck={deck} />
      ) : session.state.breakpoints && studio.platform === "web" ? (
        <BreakpointsStage html={draft.value || document.html} title={document.artifact.title} />
      ) : (
        <PreviewStage
          html={draft.value || document.html}
          title={document.artifact.title}
          viewport={viewport}
          zoom={zoom}
        />
      )}
    </View>
  );
}

/** A design system kit, read-only, with the same copy/export actions as the System panel. */
export function KitStage() {
  const { session, styles, actions, platform, data } = useStudio();
  const { kit, viewport, zoom } = session.state;
  if (!kit) return null;
  return (
    <View
      style={[
        styles.desk,
        platform === "web" ? styles.deskGrid : null,
        { flex: 1, minHeight: 0, minWidth: 0 },
      ]}
    >
      <View
        style={[
          styles.chrome,
          {
            padding: 16,
            gap: 12,
            borderBottomWidth: 1,
            borderBottomColor: styles.tints.borderMuted,
          },
        ]}
      >
        <View style={styles.row}>
          <Text style={[styles.notice, { flex: 1, minWidth: 120 }]}>
            {t("stage.kit", { name: kit.name })}
          </Text>
          <Button label={t("stage.closeKit")} onPress={session.closeKit} />
        </View>
        <View style={styles.wrap}>
          <Button
            label={t("system.kit.save")}
            disabled={Boolean(actions.busy) || !data.snapshot}
            onPress={() => actions.exportKit(kit.id, kit.path, "design")}
          />
          <Button
            label={t("system.kit.useInWorkspace")}
            variant="ghost"
            disabled={Boolean(actions.busy)}
            onPress={() => actions.useInWorkspace(kit.id)}
          />
          <Button
            label={t("system.kit.reference")}
            variant="ghost"
            disabled={Boolean(actions.busy)}
            onPress={() => actions.copyKitReference(kit.id, kit.path)}
          />
          <Button
            label={t("system.kit.copy")}
            variant="ghost"
            disabled={Boolean(actions.busy)}
            onPress={() => actions.exportKit(kit.id, kit.path, "copy")}
          />
          {platform === "web" ? (
            <Button
              label={t("system.kit.download")}
              variant="ghost"
              disabled={Boolean(actions.busy)}
              onPress={() => actions.exportKit(kit.id, kit.path, "archive")}
            />
          ) : null}
        </View>
      </View>
      <PreviewStage html={kit.html} title={`${kit.name} kit`} viewport={viewport} zoom={zoom} />
    </View>
  );
}
