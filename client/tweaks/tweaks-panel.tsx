import { useQueryClient } from "@tanstack/react-query";
import { useRpc } from "@amble/plugin/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { patchDesignTweaks } from "../../shared/actions";
import {
  parseTweaks,
  tweakValueError,
  type TweakControl,
  type TweakValue,
} from "../../shared/tweaks";
import { previewBridge } from "../comments/bridge";
import { useBridgeSnapshot } from "../comments/use-bridge";
import { useHandoff } from "../chat/handoff";
import { t } from "../i18n";
import type { StudioPanel } from "../panels/registry";
import { useStudio } from "../state/studio-context";
import { Button, Chip, EmptyState, Field, PanelSection, Segmented } from "../ui/controls";
import { SPACE } from "../ui/tokens";
import { ColorInput, RangeInput } from "./dom-inputs";
import { changedValues, formatNumber, liveValues, withEdits } from "./tweaks-model";

type Edits = Record<string, TweakValue>;

function ControlRow({
  control,
  onChange,
}: {
  control: TweakControl;
  onChange(value: TweakValue): void;
}) {
  const { styles, theme } = useStudio();
  const invalid = tweakValueError(control, control.value);
  const stacked = control.kind === "color" || control.kind === "enum" || control.kind === "string";
  return (
    <View style={{ gap: SPACE.xs, paddingVertical: SPACE.xxs }}>
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <Text style={stacked ? styles.tweakLabelStacked : styles.tweakLabel}>{control.label}</Text>
        {control.kind === "number" ? (
          <Text style={styles.caption}>{formatNumber(control.value, control.unit)}</Text>
        ) : null}
        {control.kind === "boolean" ? (
          <Segmented
            value={control.value ? "on" : "off"}
            onChange={(next) => onChange(next === "on")}
            options={[
              { value: "off", label: t("tweaks.off") },
              { value: "on", label: t("tweaks.on") },
            ]}
          />
        ) : null}
      </View>
      {control.kind === "number" ? (
        <RangeInput
          label={control.label}
          value={control.value}
          min={control.min}
          max={control.max}
          step={control.step}
          accent={theme.colors.accent}
          onChange={onChange}
        />
      ) : null}
      {control.kind === "color" ? (
        <View style={styles.row}>
          <ColorInput label={control.label} value={control.value} onChange={onChange} />
          <Field
            value={control.value}
            onChangeText={onChange}
            accessibilityLabel={t("tweaks.valueOf", { label: control.label })}
            autoCapitalize="none"
            autoCorrect={false}
            style={{ flex: 1 }}
          />
        </View>
      ) : null}
      {control.kind === "enum" ? (
        <View style={styles.wrap}>
          {control.options.map((option) => (
            <Chip
              key={option}
              label={option}
              active={control.value === option}
              onPress={() => onChange(option)}
            />
          ))}
        </View>
      ) : null}
      {control.kind === "string" ? (
        <Field
          value={control.value}
          onChangeText={onChange}
          placeholder={control.placeholder}
          accessibilityLabel={t("tweaks.valueOf", { label: control.label })}
        />
      ) : null}
      {invalid ? <Text style={styles.danger}>{invalid}</Text> : null}
    </View>
  );
}

function TweaksBody() {
  const { styles, data, draft, actions, session } = useStudio();
  const handoff = useHandoff();
  const queryClient = useQueryClient();
  const patch = useRpc(patchDesignTweaks);
  const document = data.document;
  const [edits, setEdits] = useState<Edits>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Tweaks live in the stored source; unsaved source edits would be lost by a patch of the stored
  // document, so the panel reads the draft and refuses to save over it.
  const source = draft.value || document?.html || "";
  const parsed = useMemo(() => parseTweaks(source), [source]);
  const stored = document?.artifact.id
    ? `${document.artifact.id}:${document.artifact.revision}`
    : "";

  useEffect(() => {
    setEdits({});
    setError(null);
  }, [stored]);

  const controls = useMemo(
    () => (parsed.status === "ok" ? withEdits(parsed.controls, edits) : []),
    [parsed, edits],
  );

  // Show the edits live in the preview; closing the panel shows the stored values again.
  const connected = useBridgeSnapshot().connected;
  useEffect(() => {
    if (parsed.status === "ok") previewBridge.applyTweaks(liveValues(parsed, edits));
  }, [parsed, edits, connected]);
  const latest = useRef(parsed);
  latest.current = parsed;
  useEffect(
    () => () => {
      if (latest.current.status === "ok") previewBridge.applyTweaks(latest.current.values);
    },
    [],
  );

  const copyBrief = document
    ? t("tweaks.request", { title: document.artifact.title, id: document.artifact.id })
    : "";
  const copyButton = useMemo(
    () => (
      <Button
        label={t("chat.send")}
        onPress={() =>
          void handoff(copyBrief)
            .then((how) =>
              actions.setNotice(t(how === "sent" ? "chat.sent" : "tweaks.requestCopied")),
            )
            .catch(() => actions.setNotice(t("notice.copyUnavailable")))
        }
      />
    ),
    [copyBrief, actions, handoff],
  );

  if (!document || !session.activeDesignId) {
    return (
      <View style={{ padding: SPACE.md }}>
        <Text style={styles.notice}>{t("tweaks.noDesign")}</Text>
      </View>
    );
  }

  if (parsed.status !== "ok") {
    if (parsed.status === "invalid") {
      return (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: SPACE.md, gap: SPACE.md }}
        >
          <Text style={styles.danger}>{t("tweaks.invalid", { reason: parsed.reason })}</Text>
          <Text style={styles.notice}>{t("tweaks.noneHelp")}</Text>
          <View style={styles.wrap}>{copyButton}</View>
        </ScrollView>
      );
    }
    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: SPACE.sm }}>
        <EmptyState title={t("tweaks.none")} body={t("tweaks.noneHelp")} action={copyButton} />
      </ScrollView>
    );
  }

  const changed = changedValues(parsed.controls, edits);
  const changeCount = Object.keys(changed).length;
  const blocked = controls.some((control) => tweakValueError(control, control.value) !== null);
  const canSave = changeCount > 0 && !draft.dirty && !blocked && !saving && !actions.busy;

  async function save() {
    const snapshot = data.snapshot;
    if (!document || !snapshot) return;
    setSaving(true);
    setError(null);
    try {
      const state = await patch({
        ...data.scope,
        artifactId: document.artifact.id,
        values: changed,
        expectedRevision: snapshot.revision,
      });
      queryClient.setQueryData(data.queryKey, state.snapshot);
      if (state.document) {
        queryClient.setQueryData(data.documentKey(state.document.artifact.id), state.document);
        draft.resetTo(state.document.artifact.id, state.document.html);
        actions.setNotice(t("tweaks.saved", { revision: state.document.artifact.revision }));
      }
      setEdits({});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      data.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingVertical: SPACE.sm, gap: SPACE.sm }}
    >
      <PanelSection title={t("panels.tweaks.values")}>
        <View style={[styles.row, { justifyContent: "space-between" }]}>
          <Text style={[styles.notice, { flex: 1 }]}>{t("tweaks.hint")}</Text>
          {changeCount > 0 ? (
            <View style={styles.tweakBadge}>
              <Text style={styles.tweakBadgeText}>{changeCount}</Text>
            </View>
          ) : null}
        </View>
        {draft.dirty ? <Text style={styles.danger}>{t("tweaks.dirty")}</Text> : null}
        {controls.map((control) => (
          <ControlRow
            key={control.key}
            control={control}
            onChange={(value) => setEdits((current) => ({ ...current, [control.key]: value }))}
          />
        ))}
        {error ? <Text style={styles.danger}>{error}</Text> : null}
        <View style={styles.wrap}>
          <Button
            label={t("tweaks.save")}
            variant="primary"
            disabled={!canSave}
            onPress={() => void save()}
          />
          <Button
            label={t("tweaks.reset")}
            variant="ghost"
            disabled={changeCount === 0 || saving}
            onPress={() => setEdits({})}
          />
        </View>
        <Text style={styles.caption}>
          {changeCount === 0 ? t("tweaks.unchanged") : t("tweaks.changed", { count: changeCount })}
        </Text>
      </PanelSection>
    </ScrollView>
  );
}

function TweaksPanelView() {
  const { platform, styles } = useStudio();
  if (platform !== "web") {
    return (
      <View style={{ padding: SPACE.md }}>
        <Text style={styles.notice}>{t("tweaks.unavailable")}</Text>
      </View>
    );
  }
  return <TweaksBody />;
}

export const tweaksPanel: StudioPanel = {
  id: "tweaks",
  title: () => t("tweaks.title"),
  order: 30,
  available: (studio) => studio.session.state.active.kind === "design",
  Component: TweaksPanelView,
};
