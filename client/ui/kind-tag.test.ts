import { describe, expect, test } from "vitest";
import type { DesignKind } from "../../shared/design";
import { kindTagStyle } from "./kind-tag";
import { parseColor } from "./tint";

const KINDS: DesignKind[] = ["page", "deck", "one-pager", "ui-kit"];

describe("kindTagStyle", () => {
  test("each kind gets its own ink on a light surface", () => {
    const inks = KINDS.map((kind) => kindTagStyle(kind, "#ffffff", "#111111").text.color);
    expect(new Set(inks).size).toBe(4);
    for (const ink of inks) expect(parseColor(ink)).not.toBeNull();
  });

  test("on a light surface the ink is the kind colour itself", () => {
    expect(kindTagStyle("page", "#ffffff", "#111111").text.color).toBe("#2348b8");
  });

  test("on a dark surface the ink is lifted toward the foreground", () => {
    const light = kindTagStyle("deck", "#ffffff", "#f5f5f5").text.color;
    const dark = kindTagStyle("deck", "rgb(20, 20, 20)", "#f5f5f5").text.color;
    expect(dark).not.toBe(light);
    const lifted = parseColor(dark)!;
    const base = parseColor(light)!;
    expect(lifted.r + lifted.g + lifted.b).toBeGreaterThan(base.r + base.g + base.b);
  });

  test("an unparseable surface counts as light", () => {
    expect(kindTagStyle("page", "transparent", "#111111").text.color).toBe("#2348b8");
  });

  test("fill and border are opaque colours derived from the ink and surface", () => {
    const { pill } = kindTagStyle("ui-kit", "#ffffff", "#111111");
    expect(pill.backgroundColor).toMatch(/^rgb\(\d+, \d+, \d+\)$/u);
    expect(pill.borderColor).toMatch(/^rgb\(\d+, \d+, \d+\)$/u);
    // The fill is lighter (closer to the white surface) than the border.
    const fill = parseColor(pill.backgroundColor)!;
    const border = parseColor(pill.borderColor)!;
    expect(fill.r + fill.g + fill.b).toBeGreaterThan(border.r + border.g + border.b);
    expect(pill.alignSelf).toBe("flex-start");
  });
});
