import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { COMMENT_MAX_TEXT, type CommentTarget, type DesignComment } from "../../shared/comments";
import { useHandoff } from "../chat/handoff";
import { t } from "../i18n";
import type { StudioPanel } from "../panels/registry";
import { useStudio } from "../state/studio-context";
import { Button, Chip, EmptyState, Field, ListRow, PanelSection } from "../ui/controls";
import { SPACE } from "../ui/tokens";
import { previewBridge } from "./bridge";
import { pinSpecs, safeColors } from "./bridge-protocol";
import {
  commentBrief,
  filterComments,
  openCount,
  targetLabel,
  type CommentFilter,
} from "./comments-model";
import { useBridgeEvent, useBridgeSnapshot } from "./use-bridge";
import { useDesignComments } from "./use-comments";

interface Pending {
  target: CommentTarget | null;
}

/** The numbered marker that ties a row to its pin. Resolved comments drop the accent. */
function CommentNumber({ number, resolved }: { number: number; resolved: boolean }) {
  const { theme } = useStudio();
  return (
    <View
      style={{
        minWidth: 24,
        height: 24,
        borderRadius: 12,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: resolved ? theme.colors.surface2 : theme.colors.accent,
      }}
    >
      <Text
        style={{
          color: resolved ? theme.colors.foregroundMuted : theme.colors.accentForeground,
          fontSize: 11,
          fontWeight: "700",
        }}
      >
        {number}
      </Text>
    </View>
  );
}

function CommentRow({
  comment,
  selected,
  missing,
  busy,
  onSelect,
  onEdit,
  onResolve,
  onDelete,
}: {
  comment: DesignComment;
  selected: boolean;
  missing: boolean;
  busy: boolean;
  onSelect(): void;
  onEdit(text: string): Promise<boolean>;
  onResolve(resolved: boolean): void;
  onDelete(): void;
}) {
  const { styles, theme } = useStudio();
  const [editing, setEditing] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const resolved = comment.status === "resolved";
  const meta = `${targetLabel(comment.target)} · ${t(
    comment.author === "agent" ? "comments.byAgent" : "comments.byPerson",
    { revision: comment.artifactRevision },
  )}`;
  const belowRow = { paddingHorizontal: SPACE.lg, paddingBottom: SPACE.sm };
  const leading = useMemo(
    () => <CommentNumber number={comment.number} resolved={resolved} />,
    [comment.number, resolved],
  );
  return (
    <View>
      <ListRow
        title={comment.text}
        meta={meta}
        selected={selected}
        onPress={onSelect}
        accessibilityLabel={t("comments.show", { n: comment.number })}
        leading={leading}
      />

      {editing !== null ? (
        <View style={[styles.panelSection, { paddingTop: SPACE.xs }]}>
          <Field
            multiline
            value={editing}
            maxLength={COMMENT_MAX_TEXT}
            onChangeText={setEditing}
            accessibilityLabel={t("comments.editField")}
            style={{ minHeight: 64, textAlignVertical: "top" }}
          />
          <View style={styles.wrap}>
            <Button
              label={t("comments.saveEdit")}
              variant="primary"
              disabled={busy || !editing.trim()}
              onPress={() => void onEdit(editing).then((ok) => ok && setEditing(null))}
            />
            <Button label={t("comments.cancel")} variant="ghost" onPress={() => setEditing(null)} />
          </View>
        </View>
      ) : null}

      <View style={[belowRow, { gap: SPACE.sm }]}>
        {missing ? <Text style={styles.danger}>{t("comments.missing")}</Text> : null}
        {resolved ? (
          <View style={styles.row}>
            <View
              pointerEvents="none"
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: theme.colors.foregroundMuted,
              }}
            />
            <Text style={styles.caption}>
              {comment.resolution
                ? t("comments.resolution", { note: comment.resolution })
                : t("panels.comments.resolved")}
            </Text>
          </View>
        ) : null}

        {editing === null ? (
          <View style={styles.wrap}>
            <Button
              label={resolved ? t("comments.reopen") : t("comments.resolve")}
              disabled={busy}
              onPress={() => onResolve(!resolved)}
            />
            <Button
              label={t("comments.edit")}
              variant="ghost"
              disabled={busy}
              onPress={() => setEditing(comment.text)}
            />
            {confirming ? (
              <>
                <Button
                  label={t("comments.confirmDelete")}
                  disabled={busy}
                  onPress={() => {
                    setConfirming(false);
                    onDelete();
                  }}
                />
                <Button
                  label={t("comments.cancel")}
                  variant="ghost"
                  onPress={() => setConfirming(false)}
                />
              </>
            ) : (
              <Button
                label={t("comments.delete")}
                variant="ghost"
                disabled={busy}
                onPress={() => setConfirming(true)}
              />
            )}
          </View>
        ) : null}
      </View>
    </View>
  );
}

function CommentsBody() {
  const studio = useStudio();
  const handoff = useHandoff();
  const { styles, theme, data, actions } = studio;
  const api = useDesignComments();
  const bridge = useBridgeSnapshot();
  const [filter, setFilter] = useState<CommentFilter>("open");
  const [pending, setPending] = useState<Pending | null>(null);
  const [text, setText] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { comments, artifactId } = api;
  const pins = useMemo(() => pinSpecs(comments), [comments]);
  const colors = safeColors(theme.colors.accent, theme.colors.accentForeground);

  // `connected` flips when a preview frame is created again (Code -> Preview, another design);
  // a new frame starts without pins, so send them again.
  useEffect(() => {
    previewBridge.setPins(pins, t("comments.pinLabel", { n: "{n}" }), colors);
  }, [pins, colors?.accent, colors?.text, bridge.connected]);

  // The panel owns the overlay: closing it, or switching design, ends comment mode.
  useEffect(() => {
    setPending(null);
    setText("");
    setSelectedId(null);
    return () => {
      previewBridge.setMode("off");
      previewBridge.setPins([], t("comments.pinLabel", { n: "{n}" }));
      previewBridge.focus(null);
    };
  }, [artifactId]);

  useBridgeEvent("pick", (target) => {
    setPending({ target });
    setSelectedId(null);
  });
  useBridgeEvent("pin-click", (id) => {
    setSelectedId(id);
    // A pin for a comment the current filter hides would select nothing; show everything then.
    const status = comments.find((comment) => comment.id === id)?.status;
    if (status) setFilter((current) => (current === "all" || current === status ? current : "all"));
  });
  useBridgeEvent("escape", () => previewBridge.setMode("off"));

  const visible = filterComments(comments, filter);
  const open = openCount(comments);
  const modeOn = bridge.mode === "comment";

  function select(id: string) {
    setSelectedId(id);
    previewBridge.focus(id);
  }

  const closeComposer = useCallback(() => {
    setPending(null);
    setText("");
  }, []);

  function submit() {
    if (!pending) return;
    void api.add(text, pending.target).then((ok) => {
      if (!ok) return undefined;
      setPending(null);
      setText("");
      return undefined;
    });
  }

  function copyBrief() {
    const document = data.document;
    if (!document) return;
    const brief = commentBrief({
      artifactId: document.artifact.id,
      title: document.artifact.title,
      revision: api.revision,
      comments,
    });
    void handoff(brief, document.artifact.id)
      .then((how) => actions.setNotice(t(how === "sent" ? "chat.sent" : "comments.briefCopied")))
      .catch(() => actions.setNotice(t("comments.copyUnavailable")));
  }

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingVertical: SPACE.sm, gap: SPACE.sm }}
    >
      <PanelSection title={t("panels.comments.new")}>
        <View style={styles.wrap}>
          <Button
            label={modeOn ? t("comments.mode.stop") : t("comments.mode.start")}
            variant={modeOn ? "primary" : "default"}
            disabled={!bridge.connected}
            onPress={() => previewBridge.setMode(modeOn ? "off" : "comment")}
          />
          <Button
            label={t("comments.wholeDesign")}
            variant="ghost"
            onPress={() => setPending({ target: null })}
          />
        </View>
        <Text style={styles.notice}>
          {!bridge.connected
            ? t("comments.needsPreview")
            : modeOn
              ? t("comments.mode.hint")
              : t("comments.idle")}
        </Text>

        {pending ? (
          <View style={styles.card}>
            <View style={styles.composerHead}>
              <Text style={styles.composerGlyph}>✎</Text>
              <Text style={styles.composerTarget} numberOfLines={2}>
                {t("comments.composing", { where: targetLabel(pending.target) })}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("comments.closeComposer")}
                onPress={closeComposer}
                style={styles.iconButton}
              >
                <Text style={styles.notice}>✕</Text>
              </Pressable>
            </View>
            <View style={styles.composerBody}>
              <Field
                multiline
                autoFocus
                value={text}
                maxLength={COMMENT_MAX_TEXT}
                onChangeText={setText}
                placeholder={t("comments.placeholder")}
                accessibilityLabel={t("comments.field")}
                style={styles.composerField}
              />
              <View style={styles.spaceBetween}>
                <Button label={t("comments.cancel")} variant="ghost" onPress={closeComposer} />
                <Button
                  label={t("comments.add")}
                  variant="primary"
                  disabled={api.busy || !text.trim()}
                  onPress={submit}
                />
              </View>
            </View>
          </View>
        ) : null}
      </PanelSection>

      {api.error ? (
        <Text style={[styles.danger, { paddingHorizontal: SPACE.lg }]}>{api.error}</Text>
      ) : null}

      <PanelSection title={t("panels.comments.list")}>
        <View style={styles.wrap}>
          {(["open", "resolved", "all"] as const).map((value) => (
            <Chip
              key={value}
              label={t(`comments.filter.${value}`)}
              active={filter === value}
              onPress={() => setFilter(value)}
            />
          ))}
        </View>
        <View style={styles.spaceBetween}>
          <Text style={[styles.caption, { flex: 1 }]}>
            {t("comments.openCount", { count: open })}
          </Text>
          <Button
            label={t("chat.send")}
            variant="ghost"
            disabled={open === 0}
            onPress={copyBrief}
          />
        </View>

        {api.loading ? <Text style={styles.notice}>{t("comments.loading")}</Text> : null}
        {!api.loading && visible.length === 0 ? (
          <EmptyState
            title={comments.length === 0 ? t("comments.empty") : t("comments.emptyFilter")}
          />
        ) : null}
        {visible.map((comment) => (
          <CommentRow
            key={comment.id}
            comment={comment}
            selected={selectedId === comment.id}
            missing={bridge.missing.includes(comment.id)}
            busy={api.busy}
            onSelect={() => select(comment.id)}
            onEdit={(value) => api.edit(comment.id, value)}
            onResolve={(resolved) => void api.setResolved(comment.id, resolved)}
            onDelete={() => void api.remove(comment.id)}
          />
        ))}
      </PanelSection>
    </ScrollView>
  );
}

function CommentsPanelView() {
  const { platform, styles, session } = useStudio();
  if (platform !== "web") {
    return (
      <View style={{ padding: SPACE.md }}>
        <Text style={styles.notice}>{t("comments.unavailable")}</Text>
      </View>
    );
  }
  if (!session.activeDesignId) {
    return (
      <View style={{ padding: SPACE.md }}>
        <Text style={styles.notice}>{t("comments.noDesign")}</Text>
      </View>
    );
  }
  return <CommentsBody />;
}

export const commentsPanel: StudioPanel = {
  id: "comments",
  title: () => t("comments.title"),
  order: 20,
  available: (studio) => studio.session.state.active.kind === "design",
  Component: CommentsPanelView,
};
