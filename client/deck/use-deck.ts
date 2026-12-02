import type { DeckInfo } from "../../shared/deck";
import type { StudioApi } from "../state/studio-context";
import { cachedDeck, clampSlide } from "./deck-model";

export interface DeckView {
  html: string;
  info: DeckInfo;
  count: number;
  /** The shown slide, clamped to the deck. */
  slide: number;
}

/**
 * The open design as a deck, or null when it is not one: the design must be of kind `deck`, be
 * loaded, and contain at least one slide. Uses the unsaved source when there is one, like the
 * preview does. Cheap to call from visibility checks (the scan is cached).
 */
export function deckViewOf(studio: StudioApi): DeckView | null {
  const document = studio.data.document;
  if (!document || document.artifact.kind !== "deck") return null;
  if (studio.session.activeDesignId !== document.artifact.id) return null;
  const html = studio.draft.value || document.html;
  const info = cachedDeck(html);
  if (info.slides.length === 0) return null;
  return {
    html,
    info,
    count: info.slides.length,
    slide: clampSlide(studio.session.state.slide, info.slides.length),
  };
}

/** True when the stage should show the deck view instead of the plain preview. */
export function deckStageActive(studio: StudioApi): boolean {
  return (
    studio.platform === "web" &&
    studio.session.state.mode === "preview" &&
    studio.session.state.revisionView === null &&
    deckViewOf(studio) !== null
  );
}
