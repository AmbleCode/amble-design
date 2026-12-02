import { describe, expect, it } from "vitest";
import { MENU_MIN_HEIGHT, menuMaxHeight } from "./menu-surface";

describe("menuMaxHeight", () => {
  it("uses the room below the anchor", () => {
    expect(menuMaxHeight(800, 100)).toBe(684);
  });
  it("never exceeds the window less both edges", () => {
    expect(menuMaxHeight(400, 0)).toBe(368);
  });
  it("falls back to 60% of the window without an anchor", () => {
    expect(menuMaxHeight(800, null)).toBe(480);
  });
  it("keeps a usable minimum when the anchor is near the bottom", () => {
    expect(menuMaxHeight(600, 590)).toBe(MENU_MIN_HEIGHT);
  });
});
