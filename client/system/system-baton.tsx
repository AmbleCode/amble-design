import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRpc } from "@amble/plugin/client";
import { useState } from "react";
import { Text, View } from "react-native";
import {
  getWorkspaceDesignSystem,
  setWorkspaceDesignSystem,
  validateDesignMdRpc,
} from "../../shared/actions/stream-d";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { Button } from "../ui/controls";

type Findings = {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  line?: number;
}[];

/**
 * The workspace DESIGN.md: the file later agents read before they design. Shows what is stored,
 * lets the person set it from the system they are looking at, and runs the validator.
 */
export function SystemBaton({
  systemId,
  systemName,
  content,
  locale,
}: {
  systemId: string;
  systemName: string;
  /** DESIGN.md (or DESIGN-<locale>.md) text of the selected system, once loaded. */
  content: string | null;
  locale: string | null;
}) {
  const { data, host, styles, actions } = useStudio();
  const queryClient = useQueryClient();
  const get = useRpc(getWorkspaceDesignSystem);
  const set = useRpc(setWorkspaceDesignSystem);
  const validate = useRpc(validateDesignMdRpc);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [findings, setFindings] = useState<Findings | null>(null);
  const key = ["amble-design-baton", host.id, data.scope.projectId, data.scope.workspaceId];
  const stored = useQuery({ queryKey: key, queryFn: () => get(data.scope), staleTime: 15_000 });

  async function applySystem() {
    if (!content || !stored.data) return;
    setBusy(true);
    setError(null);
    setFindings(null);
    try {
      const next = await set({
        ...data.scope,
        content,
        expectedRevision: stored.data.revision,
        source: { kind: "preset", presetId: systemId, ...(locale ? { locale } : {}) },
      });
      queryClient.setQueryData(key, next);
      actions.setNotice(t("system.baton.saved", { name: systemName }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("system.baton.failed"));
      void stored.refetch();
    } finally {
      setBusy(false);
    }
  }

  async function runValidate() {
    setBusy(true);
    setError(null);
    try {
      const result = await validate({ ...data.scope });
      setFindings(result.findings);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("system.baton.failed"));
    } finally {
      setBusy(false);
    }
  }

  const current = stored.data;
  return (
    <View style={{ gap: 8 }}>
      {stored.isPending ? (
        <Text style={styles.caption}>{t("system.loadingFile")}</Text>
      ) : stored.isError ? (
        <Text style={styles.danger}>{t("system.baton.failed")}</Text>
      ) : current?.exists ? (
        <Text style={styles.notice}>
          {t("system.baton.status", {
            revision: current.revision,
            sections: current.validation.summary.sections.length,
            errors: current.validation.summary.errors,
            warnings: current.validation.summary.warnings,
          })}
          {current.source?.presetId
            ? ` · ${t("system.baton.from", { name: current.source.presetId })}`
            : ""}
        </Text>
      ) : (
        <Text style={styles.notice}>{t("system.baton.none")}</Text>
      )}
      <View style={styles.wrap}>
        <Button
          label={t("system.baton.set")}
          disabled={busy || !content || !current}
          onPress={() => void applySystem()}
        />
        {current?.exists ? (
          <Button
            label={t("system.baton.validate")}
            variant="ghost"
            disabled={busy}
            onPress={() => void runValidate()}
          />
        ) : null}
      </View>
      {error ? <Text style={styles.danger}>{error}</Text> : null}
      {findings ? (
        findings.length === 0 ? (
          <Text style={styles.notice}>{t("system.baton.clean")}</Text>
        ) : (
          <View style={{ gap: 4 }}>
            {findings.slice(0, 6).map((finding) => (
              <Text
                key={`${finding.code}-${finding.line ?? 0}-${finding.message}`}
                style={finding.severity === "error" ? styles.danger : styles.notice}
              >
                {`${finding.severity}: ${finding.message}${finding.line ? ` (${t("system.baton.line", { line: finding.line })})` : ""}`}
              </Text>
            ))}
            {findings.length > 6 ? (
              <Text style={styles.caption}>
                {t("system.tokens.more", { count: findings.length - 6 })}
              </Text>
            ) : null}
          </View>
        )
      ) : null}
    </View>
  );
}
