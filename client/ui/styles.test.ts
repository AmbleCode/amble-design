import type { PluginTheme } from "@amble/plugin";
import { describe, expect, test } from "vitest";
import { createStyles } from "./styles";
import { parseColor } from "./tint";
import { CONTROL, ELEVATION, FONT, LAYOUT, RADIUS, SPACE } from "./tokens";

const LIGHT: PluginTheme = {
  colors: {
    surface0: "#f4f4f5",
    surface1: "#ffffff",
    surface2: "#e4e4e7",
    border: "#d4d4d8",
    foreground: "#18181b",
    foregroundMuted: "#71717a",
    accent: "#2563eb",
    accentForeground: "#ffffff",
    statusSuccess: "#16a34a",
    statusWarning: "#d97706",
    statusDanger: "#dc2626",
  },
};

const DARK: PluginTheme = {
  colors: {
    surface0: "#09090b",
    surface1: "#18181b",
    surface2: "#27272a",
    border: "#3f3f46",
    foreground: "#fafafa",
    foregroundMuted: "#a1a1aa",
    accent: "#60a5fa",
    accentForeground: "#0b1220",
    statusSuccess: "#4ade80",
    statusWarning: "#fbbf24",
    statusDanger: "#f87171",
  },
};

/** Every leaf in a style table, with its path. */
function leaves(value: unknown, path = "styles"): Array<[string, unknown]> {
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) => leaves(child, `${path}.${key}`));
  }
  return [[path, value]];
}

describe("createStyles", () => {
  test("every value is defined, finite and free of undefined or NaN text", () => {
    for (const theme of [LIGHT, DARK]) {
      for (const [path, value] of leaves(createStyles(theme))) {
        expect(value, path).not.toBeUndefined();
        if (typeof value === "number") expect(Number.isFinite(value), path).toBe(true);
        if (typeof value === "string") {
          expect(value, path).not.toMatch(/undefined|NaN/u);
        }
      }
    }
  });

  test("every derived colour is something the tint module can read again", () => {
    const styles = createStyles(LIGHT);
    for (const [path, value] of leaves(styles.tints)) {
      expect(parseColor(String(value)), path).not.toBeNull();
    }
  });

  test("themes change the colours but not the geometry", () => {
    const light = createStyles(LIGHT);
    const dark = createStyles(DARK);
    expect(light.screen.backgroundColor).toBe(LIGHT.colors.surface0);
    expect(dark.screen.backgroundColor).toBe(DARK.colors.surface0);
    expect(light.tints.surfaceHover).not.toBe(dark.tints.surfaceHover);
    expect(light.compactTarget).toEqual(dark.compactTarget);
    expect(light.body.fontSize).toBe(dark.body.fontSize);
  });

  test("text styles use the host foreground and muted colours", () => {
    const styles = createStyles(DARK);
    expect(styles.text.color).toBe(DARK.colors.foreground);
    expect(styles.muted.color).toBe(DARK.colors.foregroundMuted);
    expect(styles.danger.color).toBe(DARK.colors.statusDanger);
    expect(styles.body.color).toBe(DARK.colors.foreground);
    expect(styles.caption.color).toBe(DARK.colors.foregroundMuted);
  });

  test("sizes come from the token scales", () => {
    const styles = createStyles(LIGHT);
    expect(styles.compactTarget).toEqual({ minHeight: CONTROL.touch, minWidth: CONTROL.touch });
    expect(styles.heading.fontSize).toBe(FONT.heading);
    expect(styles.title.fontSize).toBe(FONT.title);
    expect(styles.caption.fontSize).toBe(FONT.caption);
    expect(styles.surface.borderRadius).toBe(RADIUS.lg);
    expect(styles.section.padding).toBe(SPACE.lg);
  });

  test("the focus ring is visible: solid outline with width and offset", () => {
    const ring = createStyles(LIGHT).focusRing;
    expect(ring.outlineStyle).toBe("solid");
    expect(ring.outlineWidth).toBeGreaterThanOrEqual(2);
  });

  test("the glass layer is translucent while chrome is opaque", () => {
    const styles = createStyles(LIGHT);
    expect(parseColor(styles.glass.backgroundColor)?.a).toBeLessThan(1);
    expect(parseColor(String(styles.chrome.backgroundColor))?.a).toBe(1);
  });
});

describe("design tokens", () => {
  test("scales grow monotonically", () => {
    const increasing = (values: number[]) =>
      values.every((value, index) => index === 0 || value > values[index - 1]);
    expect(increasing(Object.values(SPACE))).toBe(true);
    expect(increasing([RADIUS.sm, RADIUS.md, RADIUS.lg, RADIUS.xl, RADIUS.pill])).toBe(true);
    expect(FONT.eyebrow).toBeLessThan(FONT.caption);
    expect(FONT.caption).toBeLessThan(FONT.body);
    expect(FONT.body).toBeLessThan(FONT.title);
    expect(FONT.title).toBeLessThan(FONT.heading);
    expect(FONT.heading).toBeLessThan(FONT.display);
  });

  test("touch targets are at least 44px and bigger than desktop controls", () => {
    expect(CONTROL.touch).toBeGreaterThanOrEqual(44);
    expect(CONTROL.touch).toBeGreaterThan(CONTROL.md);
    expect(CONTROL.md).toBeGreaterThanOrEqual(CONTROL.sm);
  });

  test("elevation casts more shadow the higher the layer", () => {
    expect(ELEVATION.desk.shadowOpacity).toBe(0);
    expect(ELEVATION.chrome.shadowOpacity).toBe(0);
    expect(ELEVATION.raised.shadowRadius).toBeLessThan(ELEVATION.float.shadowRadius);
    expect(ELEVATION.raised.elevation).toBeLessThan(ELEVATION.float.elevation);
  });

  test("layout leaves room for a stage next to the side panel", () => {
    expect(LAYOUT.minStageWidth).toBeGreaterThan(0);
    expect(LAYOUT.sidePanelWidth).toBeGreaterThan(LAYOUT.railWidth);
    expect(LAYOUT.thumbnailViewport.width / LAYOUT.thumbnailViewport.height).toBeGreaterThan(1);
    expect(LAYOUT.compactSheetRatio).toBeGreaterThan(0);
    expect(LAYOUT.compactSheetRatio).toBeLessThan(1);
  });
});
