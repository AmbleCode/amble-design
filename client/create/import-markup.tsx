import { useState } from "react";
import { View } from "react-native";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { Button, Field } from "../ui/controls";

/** Paste `<artifact>` blocks or one HTML document; the result opens as a design. */
export function ImportMarkup({ onDone }: { onDone(): void }) {
  const { styles, actions } = useStudio();
  const [markup, setMarkup] = useState("");
  return (
    <View style={{ gap: 8 }}>
      <Field
        accessibilityLabel={t("import.label")}
        multiline
        value={markup}
        onChangeText={setMarkup}
        style={[styles.source, { flex: 0, minHeight: 120, borderRadius: 12, borderWidth: 1 }]}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={t("import.placeholder")}
      />
      <View style={styles.row}>
        <Button
          variant="primary"
          label={t("import.submit")}
          disabled={Boolean(actions.busy) || !markup.trim()}
          onPress={() => actions.importMarkup(markup, onDone)}
        />
      </View>
    </View>
  );
}
