import { Text, View } from "react-native";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { Field } from "../ui/controls";

/**
 * Code view: edits the draft. Saving a revision is the toolbar's Save action, so an edit here is
 * never stored until the person (or an agent through update_design_artifact) says so.
 */
export function SourceEditor() {
  const { draft, styles, data, short } = useStudio();
  const title = data.document?.artifact.title ?? "";
  return (
    <View style={[styles.desk, { flex: 1, minHeight: 0, minWidth: 0 }]}>
      {/* Upstream's Files / file-tab strip: this design is one HTML file. */}
      <View style={[styles.fileStrip, styles.chrome]}>
        <View style={styles.fileTab}>
          <Text style={styles.fileTabText}>index.html</Text>
        </View>
        <Text style={styles.fileTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.caption}>{draft.dirty ? t("source.unsaved") : t("source.saved")}</Text>
      </View>
      <Field
        accessibilityLabel={t("source.label")}
        multiline
        value={draft.value}
        onChangeText={draft.edit}
        // A low stage has no room for the roomy minimum; the field scrolls inside it.
        style={[styles.source, short ? { minHeight: 0 } : null]}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
    </View>
  );
}
