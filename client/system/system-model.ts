import {
  extractDesignTokens,
  type ExtractedTokens,
  type TokenEntry,
} from "../../shared/design-tokens";

/**
 * Pure model for the System page: what a design system's file list offers, how its tokens become
 * swatches, and small helpers. Nothing here imports React, so it runs under node tests. It never
 * reads the generated preset module; every file arrives through get_design_preset.
 */

export interface SystemPage {
  path: string;
  label: string;
}

export interface SystemFileIndex {
  previewPages: SystemPage[];
  kits: { light: string | null; dark: string | null };
  samples: SystemPage[];
  locales: { code: string; path: string }[];
  tokensCss: boolean;
  tokensJson: boolean;
  manifest: boolean;
}

export interface SystemManifestInfo {
  category: string | null;
  description: string | null;
  origin: string | null;
  pages: { path: string; title: string }[];
}

function titleCase(value: string): string {
  return value
    .replace(/\.[a-z0-9]+$/iu, "")
    .replace(/[-_]+/gu, " ")
    .replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());
}

/** Read the parts of a package manifest the page shows. Returns null for anything unreadable. */
export function parseSystemManifest(content: string | null | undefined): SystemManifestInfo | null {
  if (!content) return null;
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const text = (item: unknown): string | null =>
    typeof item === "string" && item.trim() ? item.trim() : null;
  const source =
    typeof record.source === "object" && record.source !== null
      ? (record.source as Record<string, unknown>)
      : {};
  const preview =
    typeof record.preview === "object" && record.preview !== null
      ? (record.preview as Record<string, unknown>)
      : {};
  const pages = Array.isArray(preview.pages)
    ? preview.pages.flatMap((page) => {
        if (typeof page !== "object" || page === null) return [];
        const item = page as Record<string, unknown>;
        const path = text(item.path);
        return path
          ? [{ path, title: text(item.title) ?? titleCase(path.split("/").pop() ?? path) }]
          : [];
      })
    : [];
  return {
    category: text(record.category),
    description: text(record.description),
    origin: text(source.origin),
    pages,
  };
}

/** Sort the preset's file list into the groups the page offers. Missing groups come back empty. */
export function indexSystemFiles(
  files: readonly string[],
  manifest: SystemManifestInfo | null = null,
): SystemFileIndex {
  const has = new Set(files);
  const titles = new Map((manifest?.pages ?? []).map((page) => [page.path, page.title]));
  const previewPaths = files.filter((path) => /^preview\/[^/]+\.html$/u.test(path));
  const order = (manifest?.pages ?? []).map((page) => page.path);
  previewPaths.sort((left, right) => {
    const a = order.indexOf(left);
    const b = order.indexOf(right);
    if (a >= 0 || b >= 0) return (a < 0 ? 1e6 : a) - (b < 0 ? 1e6 : b);
    return left.localeCompare(right);
  });
  const locales = files.flatMap((path) => {
    const match = /^DESIGN-([A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*)\.md$/u.exec(path);
    return match ? [{ code: match[1], path }] : [];
  });
  locales.sort((left, right) => left.code.localeCompare(right.code));
  return {
    previewPages: previewPaths.map((path) => ({
      path,
      label: titles.get(path) ?? titleCase(path.split("/").pop() ?? path),
    })),
    kits: {
      light: has.has("system/kit.html")
        ? "system/kit.html"
        : has.has("components.html")
          ? "components.html"
          : null,
      dark: has.has("system/kit.dark.html") ? "system/kit.dark.html" : null,
    },
    samples: files
      .filter((path) => /^system\/artifacts\/[^/]+\.html$/u.test(path))
      .sort()
      .map((path) => ({ path, label: titleCase(path.split("/").pop() ?? path) })),
    locales,
    tokensCss: has.has("tokens.css"),
    tokensJson: has.has("design-tokens.json"),
    manifest: has.has("manifest.json"),
  };
}

/** Tokens from tokens.css, falling back to design-tokens.json. Null when neither yields a token. */
export function systemTokens(
  css: string | null | undefined,
  json: string | null | undefined,
): ExtractedTokens | null {
  const attempt = (
    source: string | null | undefined,
    format: "css" | "dtcg",
  ): ExtractedTokens | null => {
    if (!source) return null;
    try {
      const result = extractDesignTokens(source, format);
      const count =
        result.colors.length +
        result.typography.length +
        result.spacing.length +
        result.radii.length +
        result.shadows.length;
      return count > 0 ? result : null;
    } catch {
      return null;
    }
  };
  return attempt(css, "css") ?? attempt(json, "dtcg");
}

export type ThemeMode = "light" | "dark";

const DARK_THEME = /dark|night/iu;

/** True when the token file carries values for a dark theme. */
export function hasDarkTokens(entries: readonly TokenEntry[]): boolean {
  return entries.some((entry) => entry.theme !== undefined && DARK_THEME.test(entry.theme));
}

/** Default values, with dark-theme values replacing them name for name when `mode` is dark. */
export function entriesForTheme(entries: readonly TokenEntry[], mode: ThemeMode): TokenEntry[] {
  const base = entries.filter((entry) => entry.theme === undefined);
  if (mode === "light") return base;
  const dark = new Map(
    entries
      .filter((entry) => entry.theme !== undefined && DARK_THEME.test(entry.theme))
      .map((entry) => [entry.name, entry]),
  );
  const merged = base.map((entry) => dark.get(entry.name) ?? entry);
  for (const [name, entry] of dark)
    if (!base.some((item) => item.name === name)) merged.push(entry);
  return merged;
}

/** Black or white, whichever reads better on the swatch. Null hex returns null. */
export function readableOn(hex: string | undefined): "#000000" | "#ffffff" | null {
  const match = hex ? /^#([0-9a-f]{6})/iu.exec(hex) : null;
  if (!match) return null;
  const channel = (offset: number) => {
    const value = Number.parseInt(match[1].slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  return luminance > 0.36 ? "#000000" : "#ffffff";
}

/** The system a design was built with, from the marker `withDesignSystem` leaves in its head. */
export function systemUsedByHtml(html: string | undefined): string | null {
  return html ? (/data-amble-design-system="([^"]{1,64})"/u.exec(html)?.[1] ?? null) : null;
}

export function filterSystems<Item extends { id: string; name: string; summary: string }>(
  systems: readonly Item[],
  query: string,
): Item[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...systems];
  return systems.filter((system) =>
    `${system.id} ${system.name} ${system.summary}`.toLowerCase().includes(needle),
  );
}

/** "Deutsch", "Español". Falls back to the upper-case code where Intl cannot name it. */
export function localeName(code: string): string {
  try {
    const name = new Intl.DisplayNames([code], { type: "language" }).of(code);
    if (name && name.toLowerCase() !== code.toLowerCase())
      return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
  } catch {
    // Unsupported code: use the fallback.
  }
  return code.toUpperCase();
}

/** First `max` characters, cut at a line end when one is close. */
export function excerpt(text: string, max: number): string {
  if (text.length <= max) return text.trimEnd();
  const cut = text.slice(0, max);
  const lineEnd = cut.lastIndexOf("\n");
  return `${(lineEnd > max * 0.6 ? cut.slice(0, lineEnd) : cut).trimEnd()}…`;
}
