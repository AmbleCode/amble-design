import { describe, expect, test } from "vitest";
import {
  BREAKPOINT_MIN_SCALE,
  BREAKPOINTS,
  breakpointLayout,
  type Breakpoint,
} from "./breakpoints";

describe("breakpoint layout", () => {
  test("offers desktop, tablet and mobile pages, widest first", () => {
    expect(BREAKPOINTS.map((item) => [item.id, item.width])).toEqual([
      ["desktop", 1280],
      ["tablet", 820],
      ["mobile", 390],
    ]);
  });

  test("a large stage shows every page at full size without scrolling", () => {
    const layout = breakpointLayout({ width: 3000, height: 1400 });
    expect(layout.scale).toBe(1);
    expect(layout.scrolls).toBe(false);
    expect(layout.placements.map((item) => item.outerWidth)).toEqual([1280, 820, 390]);
  });

  test("shrinks all pages by one shared scale until they fit the stage", () => {
    const layout = breakpointLayout({ width: 1200, height: 700 });
    expect(layout.scale).toBeGreaterThan(BREAKPOINT_MIN_SCALE);
    expect(layout.scale).toBeLessThan(1);
    expect(layout.scrolls).toBe(false);
    expect(layout.contentWidth).toBeLessThanOrEqual(1201);
    const [desktop, , mobile] = layout.placements;
    // Relative sizes stay true: the phone is narrower than the laptop by the same ratio.
    expect(mobile!.outerWidth / desktop!.outerWidth).toBeCloseTo(390 / 1280, 1);
  });

  test("height can be the limiting side", () => {
    const wide = breakpointLayout({ width: 4000, height: 500 });
    expect(wide.scale).toBeLessThan(0.4);
    expect(Math.max(...wide.placements.map((item) => item.outerHeight))).toBeLessThanOrEqual(500);
  });

  test("never goes below the minimum scale and then scrolls sideways", () => {
    const layout = breakpointLayout({ width: 200, height: 150 });
    expect(layout.scale).toBe(BREAKPOINT_MIN_SCALE);
    expect(layout.scrolls).toBe(true);
  });

  test("an unmeasured stage falls back to the minimum scale instead of NaN", () => {
    const layout = breakpointLayout({ width: 0, height: 0 });
    expect(Number.isFinite(layout.scale)).toBe(true);
    expect(layout.scale).toBe(BREAKPOINT_MIN_SCALE);
  });

  test("works for a custom set of breakpoints", () => {
    const custom: Breakpoint[] = [{ id: "mobile", width: 400, height: 800 }];
    const layout = breakpointLayout({ width: 1000, height: 1000 }, custom);
    expect(layout.placements).toHaveLength(1);
    expect(layout.scale).toBe(1);
  });
});
