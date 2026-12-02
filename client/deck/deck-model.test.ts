import { describe, expect, test } from "vitest";
import { designTemplate } from "../../shared/templates";
import {
  cachedDeck,
  clampSlide,
  deckKeyAction,
  fitScale,
  slideCounter,
  stepSlide,
  visibleRange,
} from "./deck-model";

describe("deck model", () => {
  test("slide indexes stay inside the deck", () => {
    expect(clampSlide(-3, 5)).toBe(0);
    expect(clampSlide(9, 5)).toBe(4);
    expect(clampSlide(2.7, 5)).toBe(2);
    expect(clampSlide(1, 0)).toBe(0);
    expect(stepSlide(4, 1, 5)).toBe(4);
    expect(stepSlide(0, -1, 5)).toBe(0);
    expect(stepSlide(1, 2, 5)).toBe(3);
  });

  test("keys map to presenter actions and leave others alone", () => {
    expect(deckKeyAction("ArrowRight")).toBe("next");
    expect(deckKeyAction(" ")).toBe("next");
    expect(deckKeyAction("PageUp")).toBe("previous");
    expect(deckKeyAction("Home")).toBe("first");
    expect(deckKeyAction("End")).toBe("last");
    expect(deckKeyAction("Escape")).toBe("exit");
    expect(deckKeyAction("n")).toBe("notes");
    expect(deckKeyAction("F")).toBe("fullscreen");
    expect(deckKeyAction("a")).toBeNull();
    expect(deckKeyAction("Tab")).toBeNull();
  });

  test("fitScale contains the canvas and waits for a measured box", () => {
    expect(fitScale({ width: 0, height: 500 }, { width: 1280, height: 720 })).toBe(0);
    expect(fitScale({ width: 640, height: 720 }, { width: 1280, height: 720 })).toBeCloseTo(0.5);
    expect(fitScale({ width: 2560, height: 360 }, { width: 1280, height: 720 })).toBeCloseTo(0.5);
  });

  test("counter reads 1-based and handles an empty deck", () => {
    expect(slideCounter(0, 12)).toBe("1 / 12");
    expect(slideCounter(0, 0)).toBe("0 / 0");
  });

  test("the rail renders only thumbnails near the visible window", () => {
    expect(visibleRange(0, 300, 100, 200, 2)).toEqual({ from: 0, to: 5 });
    expect(visibleRange(5000, 300, 100, 200, 2)).toEqual({ from: 48, to: 55 });
    expect(visibleRange(0, 300, 100, 3, 2)).toEqual({ from: 0, to: 2 });
    expect(visibleRange(0, 300, 100, 0)).toEqual({ from: 0, to: -1 });
  });

  test("cachedDeck reuses the scan for the same source", () => {
    const html = designTemplate("deck").html;
    expect(cachedDeck(html)).toBe(cachedDeck(html));
    expect(cachedDeck(html).slides.length).toBeGreaterThan(0);
  });
});
