import { useRef, useState } from "react";
import { Icon } from "@amble/plugin/client/react-native";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { designKindLabels } from "../../shared/design";
import { DESIGN_TEMPLATES, designTemplate } from "../../shared/templates";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { Button, Chip, Field, Modal } from "../ui/controls";
import { RADIUS, SPACE } from "../ui/tokens";
import { DESIGN_TYPE_CARDS, initialChoice, type CreateChoice } from "./create-model";
import { ImportMarkup } from "./import-markup";
import { PresetPicker } from "./preset-picker";

const KIND_ICON: Record<string, string> = {
  page: "Monitor",
  deck: "Presentation",
  "one-pager": "FileText",
  "ui-kit": "LayoutGrid",
};

/** The new-design dialog: title, type and starter on the left, presets and preview on the right. */
export function CreateModal() {
  const { styles, theme, data, session, actions, compact, short } = useStudio();
  const [choice, setChoice] = useState<CreateChoice>(initialChoice);
  const [importing, setImporting] = useState(false);
  const patch = (next: Partial<CreateChoice>) =>
    setChoice((previous) => ({ ...previous, ...next }));
  const busy = Boolean(actions.busy);
  const hasTemplate = choice.templateId !== "";
  const scrollRef = useRef<ScrollView>(null);
  const bodyY = useRef(0);
  const pickersY = useRef(0);
  const systemName =
    data.systems.find((item) => item.id === choice.systemId)?.name ?? t("create.none");
  const templateName =
    data.templates.find((item) => item.id === choice.templateId)?.name ?? t("create.none");

  const footer = (
    <View style={[styles.row, { flexWrap: "wrap", flexShrink: 1, maxWidth: "100%" }]}>
      {actions.error ? (
        <Text accessibilityRole="alert" style={[styles.danger, { flexBasis: "100%" }]}>
          {actions.error}
        </Text>
      ) : null}
      <Button
        label={t("create.copyBrief")}
        disabled={busy}
        onPress={() => actions.copyBrief(choice)}
      />
      <Button
        label={importing ? t("create.closeImport") : t("create.import")}
        disabled={busy}
        onPress={() => setImporting((value) => !value)}
      />
      {choice.systemId ? (
        <Button
          label={t("create.viewKit")}
          disabled={busy}
          onPress={() => actions.viewKit(choice.systemId)}
        />
      ) : null}
      <View style={{ flex: 1 }} />
      {actions.busy ? (
        <View accessibilityLiveRegion="polite" style={[styles.row, { gap: SPACE.sm }]}>
          <ActivityIndicator size="small" color={theme.colors.accent} />
          <Text style={styles.notice}>{actions.busy}…</Text>
        </View>
      ) : null}
      <Button
        variant="primary"
        label={busy ? t("create.submitting") : t("create.submit")}
        accessibilityLabel={t("create.submit")}
        disabled={busy || !data.snapshot}
        onPress={() => actions.create(choice)}
      />
    </View>
  );

  const typeCards = (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.sm }}>
      {DESIGN_TYPE_CARDS.map((card) => {
        const active = !hasTemplate && choice.kind === card.kind;
        return (
          <Pressable
            key={card.kind}
            accessibilityRole="button"
            accessibilityLabel={designKindLabels[card.kind]}
            accessibilityState={{ selected: active }}
            onPress={() => patch({ kind: card.kind, starterId: card.starterId, templateId: "" })}
            style={[
              styles.card,
              {
                flexGrow: 1,
                flexBasis: "45%",
                padding: SPACE.md,
                gap: SPACE.xs,
                borderRadius: RADIUS.lg,
                borderColor: active ? theme.colors.accent : theme.colors.border,
                borderWidth: active ? 2 : 1,
              },
              active ? { backgroundColor: styles.tints.accentSoft } : null,
            ]}
          >
            <Icon
              name={KIND_ICON[card.kind] ?? "Square"}
              size={22}
              color={active ? theme.colors.accent : theme.colors.foregroundMuted}
            />
            <Text style={styles.title}>{designKindLabels[card.kind]}</Text>
            <Text style={styles.caption}>{t(`create.type.${card.kind}`)}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  const starter = (
    <View style={[styles.section, { gap: SPACE.sm }]}>
      <Text style={[styles.body, { fontWeight: "600" }]}>{t("create.starter")}</Text>
      <View style={styles.wrap}>
        {DESIGN_TEMPLATES.map((item) => (
          <Chip
            key={item.id}
            label={item.label}
            active={!hasTemplate && choice.starterId === item.id}
            onPress={() => patch({ starterId: item.id, templateId: "" })}
          />
        ))}
      </View>
      <Text style={styles.notice}>{designTemplate(choice.starterId).summary}</Text>
    </View>
  );

  return (
    <Modal
      title={t("create.title")}
      onClose={() => session.setCreateOpen(false)}
      footer={short ? undefined : footer}
    >
      <ScrollView
        ref={scrollRef}
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ padding: SPACE.lg, gap: SPACE.lg }}
      >
        <View
          onLayout={(event) => {
            bodyY.current = event.nativeEvent.layout.y;
          }}
          style={[
            compact ? null : { flexDirection: "row", alignItems: "flex-start" },
            { gap: SPACE.lg },
          ]}
        >
          <View style={compact ? { gap: SPACE.lg } : { flex: 1, minWidth: 0, gap: SPACE.lg }}>
            {compact ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("create.summaryJump")}
                onPress={() =>
                  scrollRef.current?.scrollTo({
                    y: bodyY.current + pickersY.current,
                    animated: true,
                  })
                }
                style={[styles.row, { alignItems: "center", gap: SPACE.sm, minHeight: 44 }]}
              >
                <Text style={[styles.caption, { flex: 1 }]} numberOfLines={2}>
                  {t("create.summary", { system: systemName, template: templateName })}
                </Text>
                <Icon name="ChevronDown" size={14} color={theme.colors.foregroundMuted} />
              </Pressable>
            ) : null}
            <Field
              accessibilityLabel={t("create.titleField")}
              placeholder={t("create.titleField")}
              value={choice.title}
              onChangeText={(title) => patch({ title })}
            />
            {typeCards}
            {starter}
          </View>
          <View
            onLayout={(event) => {
              pickersY.current = event.nativeEvent.layout.y;
            }}
            style={compact ? { gap: SPACE.lg } : { flex: 1, minWidth: 0, gap: SPACE.lg }}
          >
            <PresetPicker
              label={t("create.system")}
              presets={data.systems}
              value={choice.systemId}
              onChange={(systemId) => patch({ systemId })}
              emptyHint={t("create.system.hint")}
            />
            <PresetPicker
              label={t("create.template")}
              presets={data.templates}
              value={choice.templateId}
              onChange={(templateId) => patch({ templateId })}
              categories
              emptyHint={t("create.template.hint")}
            />
          </View>
        </View>
        {importing ? <ImportMarkup onDone={() => setImporting(false)} /> : null}
        {short ? footer : null}
      </ScrollView>
    </Modal>
  );
}
