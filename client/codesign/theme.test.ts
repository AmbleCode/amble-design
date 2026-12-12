import { describe, expect, it } from "vitest";
import { ambleVariables, isDarkTheme } from "./theme";

const theme = (surface0: string) => ({
  colors: {
    surface0,
    surface1: "#111111",
    surface2: "#222222",
    border: "#333333",
    foreground: "#eeeeee",
    foregroundMuted: "#999999",
    accent: "#20744a",
    accentForeground: "#ffffff",
    statusSuccess: "#00aa00",
    statusWarning: "#aaaa00",
    statusDanger: "#aa0000",
  },
});

describe("Amble's look on the preview", () => {
  it("takes its colours from the host theme", () => {
    expect(ambleVariables(theme("#181b1a"))).toMatchObject({
      "--color-background": "#181b1a",
      "--color-accent": "#20744a",
      "--color-text-primary": "#eeeeee",
    });
  });

  it("tells a dark theme from a light one", () => {
    expect(isDarkTheme(theme("#181b1a"))).toBe(true);
    expect(isDarkTheme(theme("#ffffff"))).toBe(false);
  });
});
