/** Amble's design language as the variables the preview's screens are styled with. */
import type { PluginTheme } from "@amble/plugin";
import { RADIUS } from "../ui/tokens";

const mix = (colour: string, share: number, other = "transparent") =>
  `color-mix(in srgb, ${colour} ${share}%, ${other})`;

/** Set on the interface root, where they win over the bundled stylesheet's own values. */
export function ambleVariables(theme: PluginTheme): Record<string, string> {
  const c = theme.colors;
  return {
    "--color-background": c.surface0,
    "--color-background-secondary": c.surface1,
    "--color-surface": c.surface1,
    "--color-surface-muted": c.surface1,
    "--color-surface-elevated": c.surface1,
    "--color-surface-hover": c.surface2,
    "--color-surface-active": c.surface2,
    "--color-border": c.border,
    "--color-border-muted": c.border,
    "--color-border-subtle": c.border,
    "--color-border-strong": c.border,
    "--color-text-primary": c.foreground,
    "--color-text-secondary": c.foregroundMuted,
    "--color-text-muted": c.foregroundMuted,
    "--color-accent": c.accent,
    "--color-accent-hover": mix(c.accent, 85, c.foreground),
    "--color-accent-muted": mix(c.accent, 18),
    "--color-accent-soft": mix(c.accent, 12),
    // The selected tab and similar places: Amble fills them with a neutral surface.
    "--color-accent-tint": c.surface2,
    "--color-focus-ring": mix(c.accent, 45),
    "--color-on-accent": c.accentForeground,
    "--color-success": c.statusSuccess,
    "--color-warning": c.statusWarning,
    "--color-error": c.statusDanger,
    "--color-toast-success": c.statusSuccess,
    "--color-toast-error": c.statusDanger,
    "--radius-sm": `${RADIUS.sm}px`,
    "--radius-md": `${RADIUS.md}px`,
    "--radius-lg": `${RADIUS.lg}px`,
    "--radius-xl": `${RADIUS.lg}px`,
    "--radius-2xl": `${RADIUS.xl}px`,
  };
}

/** Whether the theme is dark, for the few upstream rules that need to know. */
export function isDarkTheme(theme: PluginTheme): boolean {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/iu.exec(theme.colors.surface0);
  if (!hex) return false;
  const [red, green, blue] = hex.slice(1).map((part) => parseInt(part, 16)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue < 128;
}
