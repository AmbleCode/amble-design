// Upstream puts its theme class on <html>; Amble owns that element and the theme itself.
export * from "../upstream/apps/desktop/src/renderer/src/store/slices/theme";

export function applyThemeClass(_theme: "light" | "dark"): void {}
