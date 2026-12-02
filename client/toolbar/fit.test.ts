import { describe, expect, it } from "vitest";
import { fitToolbar, type ToolbarFitItem } from "./fit";

const OPTIONS = { moreWidth: 80, gap: 4, separator: 5 };

function item(id: string, group: string, width: number, droppable = true): ToolbarFitItem {
  return { id, group, width, droppable };
}

const ITEMS: ToolbarFitItem[] = [
  item("view-mode", "left", 140, false),
  item("viewport", "center", 120),
  item("zoom", "center", 130),
  item("panels", "panels", 200),
  item("deck-present", "right", 100),
  item("deck-notes", "right", 80),
  item("fullscreen", "right", 36),
  item("export", "pinned", 100, false),
  item("save", "pinned", 130, false),
];

describe("fitToolbar", () => {
  it("keeps everything inline before the bar is measured", () => {
    expect(fitToolbar(ITEMS, null, OPTIONS).dropped).toEqual([]);
  });

  it("keeps everything inline when it fits", () => {
    expect(fitToolbar(ITEMS, 2000, OPTIONS).dropped).toEqual([]);
  });

  it("moves the lowest-priority actions first", () => {
    const full = fitToolbar(ITEMS, null, OPTIONS).used;
    const slightlyShort = fitToolbar(ITEMS, full - 1, OPTIONS);
    expect(slightlyShort.dropped[0]).toBe("zoom");
    expect(fitToolbar(ITEMS, 700, OPTIONS).dropped).toContain("zoom");
  });

  it("never moves Export, Save or the view switch, however narrow", () => {
    const tiny = fitToolbar(ITEMS, 100, OPTIONS);
    expect(tiny.dropped).toEqual([
      "viewport",
      "zoom",
      "panels",
      "deck-present",
      "deck-notes",
      "fullscreen",
    ]);
  });

  it("stops dropping as soon as the bar fits, counting the More button", () => {
    const fit = fitToolbar(ITEMS, 800, OPTIONS);
    expect(fit.dropped.length).toBeGreaterThan(0);
    expect(fit.used).toBeLessThanOrEqual(800);
    const tighter = fitToolbar(ITEMS, fit.used - 1, OPTIONS);
    expect(tighter.dropped.length).toBeGreaterThan(fit.dropped.length);
  });

  it("drops actions it has no priority for before core actions", () => {
    const withExtra = [...ITEMS, item("custom", "right", 90)];
    const full = fitToolbar(ITEMS, null, OPTIONS).used;
    const fit = fitToolbar(withExtra, full + 90, OPTIONS);
    expect(fit.dropped).toEqual(["custom"]);
  });

  it("does not drop actions that are not droppable even when nothing fits", () => {
    const fit = fitToolbar([item("save", "pinned", 500, false)], 10, OPTIONS);
    expect(fit.dropped).toEqual([]);
  });
});
