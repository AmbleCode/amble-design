import { useQueryClient } from "@tanstack/react-query";
import { useRpc } from "@amble/plugin/client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { patchDesignElements } from "../../shared/actions";
import type { DirectEdit } from "../../shared/direct-edit";
import { styleValueProblem } from "../../shared/direct-edit";
import { previewBridge } from "../comments/bridge";
import { useBridgeEvent, useBridgeSnapshot } from "../comments/use-bridge";
import { t } from "../i18n";
import type { StudioPanel } from "../panels/registry";
import { useStudio } from "../state/studio-context";
import { ColorInput } from "../tweaks/dom-inputs";
import { Button, Chip, Field, PanelSection } from "../ui/controls";
import { SPACE } from "../ui/tokens";
import {
  buildEdits,
  changedFields,
  describeTarget,
  formFromTarget,
  formProblems,
  removeEdit,
  type EditField,
  type EditForm,
} from "./edit-model";
import type { EditTarget } from "./edit-target";

const WEIGHTS = ["400", "500", "600", "700"] as const;
const ALIGNMENTS = ["left", "center", "right"] as const;

function Row({ label, children }: { label: string; children: ReactNode }) {
  const { styles } = useStudio();
  return (
    <View style={{ gap: SPACE.xs, paddingVertical: SPACE.xxs }}>
      <Text style={styles.tweakLabelStacked}>{label}</Text>
      {children}
    </View>
  );
}

function TextField({
  label,
  value,
  onChange,
  problem,
  multiline,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  problem?: string;
  multiline?: boolean;
}) {
  const { styles } = useStudio();
  return (
    <Row label={label}>
      <Field
        value={value}
        onChangeText={onChange}
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        multiline={multiline}
        style={multiline ? { minHeight: 72, textAlignVertical: "top" } : undefined}
      />
      {problem ? <Text style={styles.danger}>{problem}</Text> : null}
    </Row>
  );
}

function ColorField({
  label,
  value,
  onChange,
  problem,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  problem?: string;
}) {
  const { styles } = useStudio();
  return (
    <Row label={label}>
      <View style={styles.row}>
        <ColorInput label={label} value={value} onChange={onChange} />
        <Field
          value={value}
          onChangeText={onChange}
          accessibilityLabel={t("edit.valueOf", { label })}
          autoCapitalize="none"
          autoCorrect={false}
          style={{ flex: 1 }}
        />
      </View>
      {problem ? <Text style={styles.danger}>{problem}</Text> : null}
    </Row>
  );
}

function Picked({ target }: { target: EditTarget }) {
  const { data, draft, actions, styles } = useStudio();
  const queryClient = useQueryClient();
  const patch = useRpc(patchDesignElements);
  const start = useMemo(() => formFromTarget(target), [target]);
  const [form, setForm] = useState<EditForm>(start);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingInspect = useRef<string | null>(null);

  // A fresh report (another pick, or the same element after a save) starts the form over.
  useEffect(() => {
    setForm(start);
  }, [start]);

  const changed = changedFields(start, form);
  const problems = formProblems(start, form);
  const blocked = Object.keys(problems).length > 0;
  const canSave = changed.length > 0 && !blocked && !draft.dirty && !saving && !actions.busy;
  const document = data.document;

  async function commit(edits: DirectEdit[]) {
    const snapshot = data.snapshot;
    if (!document || !snapshot || edits.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const state = await patch({
        ...data.scope,
        artifactId: document.artifact.id,
        edits,
        expectedRevision: snapshot.revision,
      });
      queryClient.setQueryData(data.queryKey, state.snapshot);
      if (state.document) {
        queryClient.setQueryData(data.documentKey(state.document.artifact.id), state.document);
        draft.resetTo(state.document.artifact.id, state.document.html);
        actions.setNotice(t("edit.saved", { revision: state.document.artifact.revision }));
      }
      // The preview reloads the new source; ask for this element again once it is back.
      pendingInspect.current = target.selector;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      data.refresh();
    } finally {
      setSaving(false);
    }
  }

  useBridgeEvent("ready", () => {
    const selector = pendingInspect.current;
    if (selector) {
      pendingInspect.current = null;
      previewBridge.inspect(selector);
    }
  });

  // The frame's inline text editor and floating toolbar do not touch the document themselves: the
  // text or style they report comes back through the same validated patch path as the form, so the
  // panel, the agent and the frame share one revision history and one set of refusals.
  useBridgeEvent("edit-text", (payload) => {
    if (!document || saving || payload.selector !== target.selector || payload.tag !== target.tag)
      return;
    if (payload.after === payload.before) return;
    void commit([
      {
        op: "text",
        selector: target.selector,
        tag: target.tag,
        from: payload.before,
        text: payload.after,
      },
    ]);
  });
  useBridgeEvent("edit-style", (payload) => {
    if (!document || saving || payload.selector !== target.selector || payload.tag !== target.tag)
      return;
    const problem = styleValueProblem(payload.property, payload.value);
    if (problem) {
      setError(problem);
      return;
    }
    void commit([
      {
        op: "style",
        selector: target.selector,
        tag: target.tag,
        set: { [payload.property]: payload.value },
      },
    ]);
  });

  const set = <Key extends EditField>(field: Key, value: string) =>
    setForm((current) => ({ ...current, [field]: value }));

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingVertical: SPACE.sm, gap: SPACE.sm }}
    >
      <View style={{ paddingHorizontal: SPACE.lg, gap: SPACE.xxs }}>
        <Text style={styles.title}>{describeTarget(target)}</Text>
        <Text style={styles.caption} numberOfLines={2}>
          {target.selector}
        </Text>
      </View>
      <PanelSection title={t("panels.edit.fields")}>
        {draft.dirty ? <Text style={styles.danger}>{t("edit.dirty")}</Text> : null}
        {form.text !== null ? (
          <TextField
            label={t("edit.text")}
            value={form.text}
            multiline
            onChange={(value) => setForm((current) => ({ ...current, text: value }))}
          />
        ) : (
          <Text style={styles.notice}>{t("edit.noText")}</Text>
        )}
        <ColorField
          label={t("edit.color")}
          value={form.color}
          problem={problems.color}
          onChange={(value) => set("color", value)}
        />
        <ColorField
          label={t("edit.background")}
          value={form.background}
          problem={problems.background}
          onChange={(value) => set("background", value)}
        />
        <TextField
          label={t("edit.fontSize")}
          value={form.fontSize}
          problem={problems.fontSize}
          onChange={(value) => set("fontSize", value)}
        />
        <Row label={t("edit.weight")}>
          <View style={styles.wrap}>
            {WEIGHTS.map((weight) => (
              <Chip
                key={weight}
                label={weight}
                active={form.fontWeight === weight}
                onPress={() => set("fontWeight", weight)}
              />
            ))}
          </View>
        </Row>
        <Row label={t("edit.align")}>
          <View style={styles.wrap}>
            {ALIGNMENTS.map((align) => (
              <Chip
                key={align}
                label={t(`edit.align.${align}`)}
                active={form.textAlign === align}
                onPress={() => set("textAlign", align)}
              />
            ))}
          </View>
        </Row>
        <TextField
          label={t("edit.padding")}
          value={form.padding}
          problem={problems.padding}
          onChange={(value) => set("padding", value)}
        />
        <TextField
          label={t("edit.margin")}
          value={form.margin}
          problem={problems.margin}
          onChange={(value) => set("margin", value)}
        />
        <TextField
          label={t("edit.radius")}
          value={form.radius}
          problem={problems.radius}
          onChange={(value) => set("radius", value)}
        />
        <TextField
          label={t("edit.opacity")}
          value={form.opacity}
          problem={problems.opacity}
          onChange={(value) => set("opacity", value)}
        />
        {Object.keys(form.attrs).map((name) => (
          <TextField
            key={name}
            label={t(`edit.attr.${name}`)}
            value={form.attrs[name]!}
            problem={problems[`attr:${name}`]}
            onChange={(value) =>
              setForm((current) => ({ ...current, attrs: { ...current.attrs, [name]: value } }))
            }
          />
        ))}
        {error ? <Text style={styles.danger}>{error}</Text> : null}
        <View style={styles.wrap}>
          <Button
            label={t("edit.apply")}
            variant="primary"
            disabled={!canSave}
            onPress={() => void commit(buildEdits(target, start, form))}
          />
          <Button
            label={t("edit.reset")}
            variant="ghost"
            disabled={changed.length === 0 || saving}
            onPress={() => setForm(start)}
          />
          <Button
            label={t("edit.remove")}
            variant="ghost"
            disabled={draft.dirty || saving || Boolean(actions.busy)}
            onPress={() => void commit([removeEdit(target)])}
          />
        </View>
        <Text style={styles.caption}>
          {changed.length === 0
            ? t("edit.unchanged")
            : t("edit.changed", { count: changed.length })}
        </Text>
        <Text style={styles.caption}>{t("edit.history")}</Text>
      </PanelSection>
    </ScrollView>
  );
}

function EditBody() {
  const { styles, session, data } = useStudio();
  const bridge = useBridgeSnapshot();
  const [target, setTarget] = useState<EditTarget | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const artifactId = session.activeDesignId;
  const { mode, breakpoints, revisionView } = session.state;
  const canPick = mode === "preview" && !breakpoints && !revisionView;

  // The panel owns Edit mode: opening it turns the mode on, closing it (or changing design) off.
  // Another panel that took the mode over (Comments) is left alone.
  useEffect(() => {
    setTarget(null);
    setGone(null);
    return () => {
      if (previewBridge.getSnapshot().mode === "edit") previewBridge.setMode("off");
    };
  }, [artifactId]);
  useEffect(() => {
    if (canPick && bridge.connected && previewBridge.getSnapshot().mode !== "edit") {
      previewBridge.setMode("edit");
    }
    // Only a new frame or a return to the preview re-enables the mode, never an Escape.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canPick, bridge.connected, artifactId]);

  useBridgeEvent("edit-select", (picked) => {
    setTarget(picked);
    setGone(null);
  });
  useBridgeEvent("edit-gone", (selector) => {
    setTarget((current) => (current?.selector === selector ? null : current));
    setGone(selector);
  });
  useBridgeEvent("escape", () => {
    previewBridge.setMode("off");
    session.setSidePanel(null);
  });

  if (!data.document || !artifactId) {
    return (
      <View style={{ padding: 12 }}>
        <Text style={styles.notice}>{t("edit.noDesign")}</Text>
      </View>
    );
  }
  if (!canPick) {
    return (
      <View style={{ padding: 12, gap: 10 }}>
        <Text style={styles.notice}>
          {mode !== "preview" ? t("edit.needsPreview") : t("edit.needsSingle")}
        </Text>
        <View style={styles.wrap}>
          {mode !== "preview" ? (
            <Button label={t("edit.showPreview")} onPress={() => session.setMode("preview")} />
          ) : null}
          {breakpoints ? (
            <Button label={t("edit.showSingle")} onPress={() => session.setBreakpoints(false)} />
          ) : null}
        </View>
      </View>
    );
  }
  if (!target) {
    return (
      <View style={{ padding: 12, gap: 8 }}>
        <Text style={styles.notice}>{t("edit.idle")}</Text>
        {gone ? <Text style={styles.caption}>{t("edit.gone")}</Text> : null}
        <Text style={styles.caption}>{t("edit.limits")}</Text>
      </View>
    );
  }
  return <Picked target={target} />;
}

function EditPanelView() {
  const { platform, styles } = useStudio();
  if (platform !== "web") {
    return (
      <View style={{ padding: 12 }}>
        <Text style={styles.notice}>{t("edit.unavailable")}</Text>
      </View>
    );
  }
  return <EditBody />;
}

export const editPanel: StudioPanel = {
  id: "edit",
  title: () => t("edit.title"),
  order: 25,
  available: (studio) => studio.session.state.active.kind === "design" && studio.platform === "web",
  Component: EditPanelView,
};
