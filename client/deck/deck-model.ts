import { parseDeck, type DeckInfo } from "../../shared/deck";

export type DeckKeyAction =
  | "next"
  | "previous"
  | "first"
  | "last"
  | "exit"
  | "notes"
  | "fullscreen";

/** Keep a slide index inside the deck. */
export function clampSlide(index: number, count: number): number {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, Math.floor(index)));
}

export function stepSlide(index: number, delta: number, count: number): number {
  return clampSlide(index + delta, count);
}

/** What a key press means in the deck stage and presenter, or null when it is not ours. */
export function deckKeyAction(key: string): DeckKeyAction | null {
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
    case "PageDown":
    case " ":
    case "Enter":
      return "next";
    case "ArrowLeft":
    case "ArrowUp":
    case "PageUp":
    case "Backspace":
      return "previous";
    case "Home":
      return "first";
    case "End":
      return "last";
    case "Escape":
      return "exit";
    case "n":
    case "N":
      return "notes";
    case "f":
    case "F":
      return "fullscreen";
    default:
      return null;
  }
}

/** Scale that fits a canvas inside a box without cropping. 0 until the box is measured. */
export function fitScale(
  box: { width: number; height: number },
  canvas: { width: number; height: number },
): number {
  if (box.width <= 0 || box.height <= 0) return 0;
  return Math.min(box.width / canvas.width, box.height / canvas.height);
}

/** "3 / 12" */
export function slideCounter(index: number, count: number): string {
  return `${count === 0 ? 0 : index + 1} / ${count}`;
}

/** Index range of rail items worth rendering as frames, given a scroll offset and viewport. */
export function visibleRange(
  offset: number,
  viewport: number,
  itemExtent: number,
  count: number,
  overscan = 3,
): { from: number; to: number } {
  if (count <= 0 || itemExtent <= 0) return { from: 0, to: -1 };
  const first = Math.floor(offset / itemExtent);
  const last = Math.ceil((offset + Math.max(viewport, itemExtent)) / itemExtent);
  return {
    from: Math.max(0, first - overscan),
    to: Math.min(count - 1, last + overscan),
  };
}

let cached: { html: string; info: DeckInfo } | null = null;

/** parseDeck with a one-entry cache, so toolbar checks and the stage share one scan. */
export function cachedDeck(html: string): DeckInfo {
  if (cached && cached.html === html) return cached.info;
  const info = parseDeck(html);
  cached = { html, info };
  return info;
}
