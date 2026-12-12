import { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { diffHunks, diffLines, type DiffOp } from "../../shared/line-diff";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { Button } from "../ui/controls";
import { mix } from "../ui/tint";

const ROWS_PER_PAGE = 400;

/** A line-based diff of two texts, with context hunks and a bound on rendered rows. */
export function DiffView({ oldText, newText }: { oldText: string; newText: string }) {
  const { styles, theme } = useStudio();
  const [pages, setPages] = useState(1);
  const diff = useMemo(() => diffLines(oldText, newText), [oldText, newText]);
  const hunks = useMemo(() => diffHunks(diff, 3), [diff]);
  const rows = useMemo(() => {
    const flat: ({ gap: true } | { gap: false; op: DiffOp })[] = [];
    let last = -1;
    for (const hunk of hunks) {
      if (last >= 0 && hunk.start > last + 1) flat.push({ gap: true });
      for (const op of hunk.ops) flat.push({ gap: false, op });
      last = hunk.start + hunk.ops.length - 1;
    }
    return flat;
  }, [hunks]);
  const shown = rows.slice(0, pages * ROWS_PER_PAGE);

  const colours = {
    add: {
      backgroundColor: mix(theme.colors.statusSuccess, theme.colors.surface1, 0.18),
      marker: theme.colors.statusSuccess,
    },
    remove: {
      backgroundColor: mix(theme.colors.statusDanger, theme.colors.surface1, 0.18),
      marker: theme.colors.statusDanger,
    },
    equal: { backgroundColor: "transparent", marker: theme.colors.foregroundMuted },
  } as const;

  if (diff.identical) {
    return (
      <View style={{ padding: 16 }}>
        <Text style={styles.notice}>{t("revisions.diff.identical")}</Text>
      </View>
    );
  }

  const shownRows = shown.map((row, position) => ({ id: `row-${position}`, row }));

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <View style={[styles.row, { paddingHorizontal: 12, paddingVertical: 8, flexWrap: "wrap" }]}>
        <Text style={[styles.buttonText, { color: theme.colors.statusSuccess }]}>
          {t("revisions.diff.added", { count: diff.added })}
        </Text>
        <Text style={[styles.buttonText, { color: theme.colors.statusDanger }]}>
          {t("revisions.diff.removed", { count: diff.removed })}
        </Text>
        {diff.truncated ? <Text style={styles.notice}>{t("revisions.diff.truncated")}</Text> : null}
      </View>
      <ScrollView accessibilityLabel={t("revisions.diff.label")} style={{ flex: 1 }}>
        <ScrollView horizontal contentContainerStyle={{ minWidth: "100%" }}>
          <View style={{ minWidth: "100%", paddingBottom: 12 }}>
            {shownRows.map(({ id, row }) =>
              row.gap ? (
                <Text
                  key={id}
                  style={[styles.caption, { paddingHorizontal: 12, paddingVertical: 2 }]}
                >
                  ⋯
                </Text>
              ) : (
                <View
                  key={id}
                  style={{
                    flexDirection: "row",
                    backgroundColor: colours[row.op.type].backgroundColor,
                    paddingHorizontal: 8,
                  }}
                >
                  <Text
                    style={[
                      styles.caption,
                      { width: 38, textAlign: "right", fontFamily: "monospace" },
                    ]}
                  >
                    {row.op.oldLine ?? ""}
                  </Text>
                  <Text
                    style={[
                      styles.caption,
                      { width: 38, textAlign: "right", fontFamily: "monospace" },
                    ]}
                  >
                    {row.op.newLine ?? ""}
                  </Text>
                  <Text
                    style={{
                      width: 18,
                      textAlign: "center",
                      color: colours[row.op.type].marker,
                      fontFamily: "monospace",
                      fontSize: 12,
                    }}
                  >
                    {row.op.type === "add" ? "+" : row.op.type === "remove" ? "−" : " "}
                  </Text>
                  <Text
                    style={{
                      color: theme.colors.foreground,
                      fontFamily: "monospace",
                      fontSize: 12,
                      lineHeight: 18,
                    }}
                  >
                    {row.op.line === "" ? " " : row.op.line}
                  </Text>
                </View>
              ),
            )}
            {shown.length < rows.length ? (
              <View style={{ padding: 12, alignItems: "flex-start" }}>
                <Button
                  label={t("revisions.diff.more", { count: rows.length - shown.length })}
                  onPress={() => setPages((value) => value + 1)}
                />
              </View>
            ) : null}
          </View>
        </ScrollView>
      </ScrollView>
    </View>
  );
}
