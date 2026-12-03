import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import { Text, View } from "react-native";
import { variantGroupOf } from "../../shared/variants";
import { t } from "../i18n";
import { ColumnsStage, type StageColumn } from "../preview/columns-stage";
import { useStudio } from "../state/studio-context";
import { Button } from "../ui/controls";

const COMPARE_WIDTH = 1280;
const COMPARE_HEIGHT = 800;

/**
 * Several designs side by side (an original and its variants). The open design shows its unsaved
 * source; the others show their stored revision, re-read when the snapshot says it moved.
 */
export function CompareStage({ ids }: { ids: readonly string[] }) {
  const { data, draft, session, styles } = useStudio();
  const activeId = session.activeDesignId;
  const reads = useQueries({
    queries: ids.map((id) => ({
      queryKey: data.documentKey(id),
      queryFn: () => data.read({ ...data.scope, artifactId: id }),
    })),
  });
  const group = useMemo(
    () => (activeId ? variantGroupOf(data.artifacts, activeId) : null),
    [data.artifacts, activeId],
  );
  const columns = useMemo<StageColumn[]>(() => {
    const out: StageColumn[] = [];
    ids.forEach((id, index) => {
      const document = reads[index]?.data;
      if (!document) return;
      const role = group?.base?.id === id ? t("variants.original") : t("variants.variant");
      const html = id === activeId ? draft.value || document.html : document.html;
      out.push({
        key: id,
        label: `${document.artifact.title} · ${role}`,
        title: t("variants.frame", { title: document.artifact.title }),
        html,
        width: COMPARE_WIDTH,
        height: COMPARE_HEIGHT,
      });
    });
    return out;
    // `reads` is a new array every render; its members' data is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, reads.map((query) => query.data).join("|"), group, activeId, draft.value]);
  const failed = reads.find((query) => query.isError);

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <View style={[styles.row, { padding: 12 }]}>
        <Text style={[styles.notice, { flex: 1 }]}>
          {t("variants.comparing", { count: ids.length })}
        </Text>
        <Button label={t("variants.stopCompare")} onPress={() => session.setCompare(null)} />
      </View>
      {failed ? (
        <Text style={[styles.danger, { paddingHorizontal: 12 }]}>{t("variants.readFailed")}</Text>
      ) : null}
      <ColumnsStage columns={columns} label={t("variants.compare")} />
    </View>
  );
}
