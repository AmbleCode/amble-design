import { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { checkAccessibility, type A11yReport, type A11ySeverity } from "../../shared/a11y";
import { t } from "../i18n";
import type { StudioPanel } from "../panels/registry";
import { useStudio } from "../state/studio-context";
import { Button, ListRow, PanelSection } from "../ui/controls";
import { SPACE } from "../ui/tokens";

const SEVERITY_LABEL: Record<A11ySeverity, () => string> = {
  error: () => t("a11y.error"),
  warning: () => t("a11y.warning"),
  info: () => t("a11y.info"),
};

/** A leading colour chip that carries the severity; the label text sits beside it. */
function SeverityDot({ severity }: { severity: A11ySeverity }) {
  const { theme } = useStudio();
  const color =
    severity === "error"
      ? theme.colors.statusDanger
      : severity === "warning"
        ? theme.colors.statusWarning
        : theme.colors.foregroundMuted;
  return (
    <View
      pointerEvents="none"
      style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }}
    />
  );
}

function A11yBody() {
  const { styles, draft, data } = useStudio();
  const document = data.document;
  const html = draft.value || document?.html || "";
  const [result, setResult] = useState<{ report: A11yReport; html: string } | null>(null);
  const findingsWithLeading = useMemo(
    () =>
      result?.report.findings.map((finding) => ({
        finding,
        leading: <SeverityDot severity={finding.severity} />,
      })) ?? null,
    [result],
  );

  if (!document) {
    return (
      <View style={{ padding: SPACE.md }}>
        <Text style={styles.notice}>{t("a11y.noDesign")}</Text>
      </View>
    );
  }
  const report = result?.report ?? null;
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingVertical: SPACE.sm, gap: SPACE.sm }}
    >
      <View style={{ paddingHorizontal: SPACE.lg, gap: SPACE.md }}>
        <Text style={styles.notice}>{t("a11y.intro")}</Text>
        <View style={styles.wrap}>
          <Button
            label={report ? t("a11y.recheck") : t("a11y.check")}
            variant="primary"
            onPress={() => setResult({ report: checkAccessibility(html), html })}
          />
        </View>
      </View>
      {result && result.html !== html ? (
        <Text style={[styles.caption, { paddingHorizontal: SPACE.lg }]}>{t("a11y.stale")}</Text>
      ) : null}
      {report ? (
        <PanelSection title={t("panels.a11y.results")}>
          <Text style={styles.title} accessibilityRole="header">
            {report.findings.length === 0
              ? t("a11y.none")
              : t("a11y.summary", {
                  errors: String(report.summary.errors),
                  warnings: String(report.summary.warnings),
                  infos: String(report.summary.infos),
                })}
          </Text>
          <Text style={styles.caption}>
            {t("a11y.coverage", {
              checked: String(report.summary.contrastChecked),
              skipped: String(report.summary.contrastSkipped),
            })}
          </Text>
          {findingsWithLeading?.map(({ finding, leading }) => {
            return (
              <View key={`${finding.code}-${finding.path}-${finding.line}-${finding.message}`}>
                <ListRow
                  title={finding.message}
                  meta={`${SEVERITY_LABEL[finding.severity]()}${finding.wcag ? ` · WCAG ${finding.wcag}` : ""}`}
                  leading={leading}
                  accessibilityLabel={`${SEVERITY_LABEL[finding.severity]()}: ${finding.message}`}
                />
                <View style={{ paddingHorizontal: SPACE.lg, paddingBottom: SPACE.sm }}>
                  <Text style={styles.caption} selectable>
                    {t("a11y.where", { path: finding.path, line: String(finding.line) })}
                  </Text>
                </View>
              </View>
            );
          })}
          {report.truncated ? <Text style={styles.caption}>{t("a11y.truncated")}</Text> : null}
          <Text style={styles.caption}>{report.limits}</Text>
        </PanelSection>
      ) : null}
    </ScrollView>
  );
}

function A11yPanelView() {
  return <A11yBody />;
}

export const a11yPanel: StudioPanel = {
  id: "a11y",
  title: () => t("a11y.title"),
  order: 48,
  available: (studio) => studio.session.state.active.kind === "design",
  Component: A11yPanelView,
};
