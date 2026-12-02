import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import type { DeckSlide } from "../../shared/deck";
import { DECK_MAX_NOTES_CHARS } from "../../shared/deck";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { Button, Field } from "../ui/controls";
import { useSlideNotes } from "./use-slide-notes";

/** Speaker notes of the shown slide, with an editor that saves through set_design_slide_notes. */
export function NotesDrawer({ slide, total }: { slide: DeckSlide; total: number }) {
  const { styles, draft, actions } = useStudio();
  const saver = useSlideNotes();
  const [value, setValue] = useState(slide.notes);

  // Follow the stored notes when another slide is shown or an agent changes them.
  useEffect(() => setValue(slide.notes), [slide.index, slide.notes]);

  const unchanged = value.trim() === slide.notes;
  const locked = draft.dirty;
  return (
    <View
      accessibilityLabel={t("deck.notes.drawer")}
      style={[styles.section, { margin: 12, marginTop: 0, gap: 6 }]}
    >
      <View style={styles.row}>
        <Text style={[styles.title, { flex: 1 }]} numberOfLines={1}>
          {t("deck.notes.title", { slide: slide.index + 1, total })}
        </Text>
        <Button
          label={t("deck.notes.save")}
          variant="primary"
          disabled={unchanged || locked || saver.pending || Boolean(actions.busy)}
          onPress={() => void saver.save(slide.index, value)}
        />
      </View>
      <Field
        accessibilityLabel={t("deck.notes.field")}
        placeholder={t("deck.notes.empty")}
        multiline
        maxLength={DECK_MAX_NOTES_CHARS}
        value={value}
        onChangeText={setValue}
        editable={!locked}
        style={{ minHeight: 64, maxHeight: 140, textAlignVertical: "top" }}
      />
      {locked ? <Text style={styles.caption}>{t("deck.notes.locked")}</Text> : null}
      {saver.error ? <Text style={styles.danger}>{saver.error}</Text> : null}
    </View>
  );
}
