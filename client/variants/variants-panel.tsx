import { useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import { compareIds } from "../../shared/variants";
import { t } from "../i18n";
import type { StudioPanel } from "../panels/registry";
import { useStudio } from "../state/studio-context";
import { Button, ListRow, PanelSection } from "../ui/controls";
import { SPACE } from "../ui/tokens";
import { useVariants } from "./use-variants";

function VariantsBody() {
  const { styles, session, draft, actions, data } = useStudio();
  const variants = useVariants();
  const { group } = variants;
  const document = data.document;
  const busy = variants.pending || Boolean(actions.busy);
  const comparing = session.state.compare !== null;
  const members = useMemo(
    () => (group ? [...(group.base ? [group.base] : []), ...group.variants] : []),
    [group],
  );
  const leadingById = useMemo(
    () =>
      new Map(
        members.map((member) => [
          member.id,
          <Text key={member.id} style={styles.caption}>
            r{member.revision}
          </Text>,
        ]),
      ),
    [members, styles.caption],
  );

  if (!document) {
    return (
      <View style={{ padding: SPACE.md }}>
        <Text style={styles.notice}>{t("variants.noDesign")}</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingVertical: SPACE.sm, gap: SPACE.sm }}
    >
      <PanelSection title={t("panels.variants.members")}>
        <Text style={styles.notice}>{group ? t("variants.hint") : t("variants.intro")}</Text>
        {draft.dirty ? <Text style={styles.caption}>{t("variants.dirty")}</Text> : null}
        <View style={styles.wrap}>
          <Button
            label={t("variants.create")}
            variant="primary"
            disabled={busy}
            onPress={variants.create}
          />
          {group && members.length >= 2 ? (
            <Button
              label={comparing ? t("variants.stopCompare") : t("variants.compare")}
              variant="ghost"
              disabled={busy}
              onPress={() => session.setCompare(comparing ? null : compareIds(group))}
            />
          ) : null}
        </View>
        {variants.error ? <Text style={styles.danger}>{variants.error}</Text> : null}

        {members.map((member) => {
          const isBase = group?.base?.id === member.id;
          const current = member.id === session.activeDesignId;
          const hasOpen = !current;
          const hasUse = !isBase && Boolean(group?.base);
          const leading = leadingById.get(member.id);
          return (
            <View key={member.id}>
              <ListRow
                title={member.title}
                meta={isBase ? t("variants.original") : t("variants.variant")}
                selected={current}
                accessibilityLabel={member.title}
                leading={leading}
              />
              {hasOpen || hasUse ? (
                <View
                  style={[styles.wrap, { paddingHorizontal: SPACE.lg, paddingBottom: SPACE.sm }]}
                >
                  {hasOpen ? (
                    <Button
                      variant="ghost"
                      label={t("variants.open")}
                      accessibilityLabel={t("variants.openTitle", { title: member.title })}
                      onPress={() => session.openDesign(member.id)}
                    />
                  ) : null}
                  {hasUse ? (
                    <Button
                      variant="ghost"
                      label={t("variants.use")}
                      accessibilityLabel={t("variants.useTitle", { title: member.title })}
                      disabled={busy || draft.dirty}
                      onPress={() => variants.adopt(member.id)}
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
        {group && !group.base ? (
          <Text style={styles.caption}>{t("variants.noOriginal")}</Text>
        ) : null}
        {group ? <Text style={styles.caption}>{t("variants.history")}</Text> : null}
      </PanelSection>
    </ScrollView>
  );
}

function VariantsPanelView() {
  const { platform, styles } = useStudio();
  if (platform !== "web") {
    return (
      <View style={{ padding: SPACE.md }}>
        <Text style={styles.notice}>{t("variants.unavailable")}</Text>
      </View>
    );
  }
  return <VariantsBody />;
}

export const variantsPanel: StudioPanel = {
  id: "variants",
  title: () => t("variants.title"),
  order: 45,
  available: (studio) => studio.session.state.active.kind === "design" && studio.platform === "web",
  Component: VariantsPanelView,
};
