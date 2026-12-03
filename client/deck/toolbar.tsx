import { t } from "../i18n";
import type { ToolbarAction } from "../toolbar/registry";
import { useStudio } from "../state/studio-context";
import { Button } from "../ui/controls";
import { deckStageActive } from "./use-deck";

function PresentControl() {
  const { session } = useStudio();
  return (
    <Button
      variant="toolbar"
      glyph="▶"
      label={t("deck.present")}
      onPress={() => session.setPresenting(true)}
    />
  );
}

function NotesControl() {
  const { session } = useStudio();
  const open = session.state.notesOpen;
  return (
    <Button
      label={t("deck.notes.toggle")}
      variant="toolbar"
      pressed={open}
      onPress={() => session.setNotesOpen(!open)}
    />
  );
}

/** Start the presenter. Shown only while a deck design is on the deck stage. */
export const deckPresentAction: ToolbarAction = {
  id: "deck-present",
  slot: "right",
  order: 15,
  Component: PresentControl,
  // On a phone the bar has no room for it; the deck stage carries its own Present button there.
  visible: deckStageActive,
  overflow: (studio) => [
    {
      id: "deck-present",
      label: t("deck.present"),
      onPress: () => studio.session.setPresenting(true),
    },
  ],
};

/** Show or hide the speaker notes drawer under the slide. */
export const deckNotesAction: ToolbarAction = {
  id: "deck-notes",
  slot: "right",
  order: 16,
  Component: NotesControl,
  visible: deckStageActive,
  overflow: (studio) => [
    {
      id: "deck-notes",
      label: t("deck.notes.toggle"),
      selected: studio.session.state.notesOpen,
      onPress: () => studio.session.setNotesOpen(!studio.session.state.notesOpen),
    },
  ],
};
