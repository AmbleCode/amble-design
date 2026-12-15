import {
  extractDesignTokens,
  type ExtractedTokens,
  type TokenEntry,
  type TokenWarning,
} from "./design-tokens";
import { scanHtml, allElements } from "./html-tree";

/**
 * Design token export: the other half of the round trip that `extractDesignTokens` starts. Tokens
 * come from a design's own CSS custom properties (or from pasted text) and leave as CSS variables,
 * a Tailwind v4 `@theme` block or Design Tokens (DTCG) JSON. Pure text in, text out; nothing is
 * fetched, executed or written. Original Amble code over the public formats.
 *
 * DTCG notes. The output follows the Design Tokens Community Group format that tools such as
 * Style Dictionary and Tokens Studio read: `$value`, `$type`, `$description`, colours as hex
 * strings and dimensions as strings with a unit. Box shadows are kept as the CSS string because
 * the draft's shadow object cannot represent every CSS shadow; the token says so. Themes other than
 * the default ride along in `$extensions["dev.lyre.design"].themes`.
 */

export type TokenExportFormat = "css" | "tailwind" | "dtcg";

export const TOKEN_EXPORT_FORMATS: readonly TokenExportFormat[] = ["css", "tailwind", "dtcg"];

export interface TokenExport {
  format: TokenExportFormat;
  fileName: string;
  mediaType: string;
  content: string;
  /** Distinct token names written (default theme plus any themed overrides count once). */
  count: number;
  warnings: TokenWarning[];
}

export const TOKEN_EXPORT_NO_TOKENS = "LYRE_DESIGN_TOKENS_NONE";

type Group =
  | "color"
  | "font-family"
  | "font-size"
  | "font-weight"
  | "line-height"
  | "letter-spacing"
  | "spacing"
  | "radius"
  | "shadow";

interface Flat extends TokenEntry {
  group: Group;
}

const ORDER: readonly Group[] = [
  "color",
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "letter-spacing",
  "spacing",
  "radius",
  "shadow",
];

const TYPOGRAPHY_GROUP: Record<string, Group> = {
  fontFamily: "font-family",
  fontSize: "font-size",
  fontWeight: "font-weight",
  lineHeight: "line-height",
  letterSpacing: "letter-spacing",
};

function flatten(tokens: ExtractedTokens): Flat[] {
  return [
    ...tokens.colors.map((entry) => ({ ...entry, group: "color" as const })),
    ...tokens.typography.map((entry) => ({ ...entry, group: TYPOGRAPHY_GROUP[entry.property]! })),
    ...tokens.spacing.map((entry) => ({ ...entry, group: "spacing" as const })),
    ...tokens.radii.map((entry) => ({ ...entry, group: "radius" as const })),
    ...tokens.shadows.map((entry) => ({ ...entry, group: "shadow" as const })),
  ].sort((left, right) => ORDER.indexOf(left.group) - ORDER.indexOf(right.group));
}

/** Colours leave as the converted hex when there is one, otherwise as written. */
function valueOf(entry: Flat): string {
  return entry.group === "color" ? (entry.hex ?? entry.value) : entry.value;
}

const SAFE_NAME = /^[A-Za-z0-9_-]{1,80}$/u;
/** Theme selectors come from the source CSS; only plain selector characters are written back. */
const SAFE_THEME = /^[A-Za-z0-9 _.#:[\]="'*^$|~>+,()-]{1,120}$/u;
/** A value is written into a declaration, so it must not be able to end it or open a block. */
function safeValue(value: string): boolean {
  return value.length > 0 && value.length <= 400 && !/[{};\n\r]|<\/?[a-z!]|\/\*|\*\//iu.test(value);
}

interface Usable {
  entries: Flat[];
  skipped: number;
}

function usable(tokens: ExtractedTokens): Usable {
  const entries: Flat[] = [];
  let skipped = 0;
  for (const entry of flatten(tokens)) {
    const themeOk = entry.theme === undefined || SAFE_THEME.test(entry.theme);
    if (SAFE_NAME.test(entry.name) && safeValue(valueOf(entry)) && themeOk) entries.push(entry);
    else skipped += 1;
  }
  return { entries, skipped };
}

function themeBlock(theme: string, body: string): string {
  return theme === "dark"
    ? `@media (prefers-color-scheme: dark) {\n  :root {\n${indent(body, 4)}\n  }\n}`
    : `${theme} {\n${indent(body, 2)}\n}`;
}

function indent(text: string, spaces: number): string {
  const pad = " ".repeat(spaces);
  return text
    .split("\n")
    .map((line) => (line ? pad + line : line))
    .join("\n");
}

function byTheme(entries: readonly Flat[]): Map<string | undefined, Flat[]> {
  const out = new Map<string | undefined, Flat[]>();
  for (const entry of entries) {
    const list = out.get(entry.theme) ?? [];
    list.push(entry);
    out.set(entry.theme, list);
  }
  return out;
}

function toCss(entries: readonly Flat[]): string {
  const themes = byTheme(entries);
  const blocks: string[] = [];
  const base = themes.get(undefined) ?? [];
  if (base.length > 0) {
    blocks.push(
      `:root {\n${base.map((entry) => `  --${entry.name}: ${valueOf(entry)};`).join("\n")}\n}`,
    );
  }
  for (const [theme, list] of themes) {
    if (theme === undefined) continue;
    blocks.push(
      themeBlock(theme, list.map((entry) => `--${entry.name}: ${valueOf(entry)};`).join("\n")),
    );
  }
  return `${blocks.join("\n\n")}\n`;
}

/** Tailwind v4 theme namespaces. The token name keeps its own prefix when it already has it. */
const TAILWIND_NAMESPACE: Record<Group, string> = {
  color: "color",
  "font-family": "font",
  "font-size": "text",
  "font-weight": "font-weight",
  "line-height": "leading",
  "letter-spacing": "tracking",
  spacing: "spacing",
  radius: "radius",
  shadow: "shadow",
};

function tailwindName(entry: Flat): string {
  const namespace = TAILWIND_NAMESPACE[entry.group];
  if (entry.name === namespace || entry.name.startsWith(`${namespace}-`)) return entry.name;
  // `--font-sans` is already a family name; only strip a competing prefix from the same family.
  return `${namespace}-${entry.name}`;
}

function toTailwind(entries: readonly Flat[]): string {
  const themes = byTheme(entries);
  const blocks: string[] = [];
  const base = themes.get(undefined) ?? [];
  if (base.length > 0) {
    const seen = new Set<string>();
    const lines: string[] = [];
    for (const entry of base) {
      const name = tailwindName(entry);
      if (seen.has(name)) continue;
      seen.add(name);
      lines.push(`  --${name}: ${valueOf(entry)};`);
    }
    blocks.push(`@theme {\n${lines.join("\n")}\n}`);
  }
  for (const [theme, list] of themes) {
    if (theme === undefined) continue;
    blocks.push(
      themeBlock(
        theme,
        list.map((entry) => `--${tailwindName(entry)}: ${valueOf(entry)};`).join("\n"),
      ),
    );
  }
  return `${blocks.join("\n\n")}\n`;
}

const DTCG_TYPE: Partial<Record<Group, string>> = {
  color: "color",
  "font-family": "fontFamily",
  "font-size": "dimension",
  "font-weight": "fontWeight",
  "line-height": "number",
  "letter-spacing": "dimension",
  spacing: "dimension",
  radius: "dimension",
};

function dtcgValue(entry: Flat): string | number | string[] {
  const value = valueOf(entry);
  if (entry.group === "font-weight" && /^\d{3}$/u.test(value)) return Number(value);
  if (entry.group === "line-height" && /^\d+(\.\d+)?$/u.test(value)) return Number(value);
  if (entry.group === "font-family") {
    const parts = value
      .split(",")
      .map((part) => part.trim().replace(/^["']|["']$/gu, ""))
      .filter(Boolean);
    return parts.length > 1 ? parts : (parts[0] ?? value);
  }
  return value;
}

function toDtcg(entries: readonly Flat[]): string {
  const root: Record<string, Record<string, Record<string, unknown>>> = {};
  const themes = byTheme(entries);
  const base = themes.get(undefined) ?? [];
  const token = (entry: Flat): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    const type = DTCG_TYPE[entry.group];
    out.$value = dtcgValue(entry);
    if (type) out.$type = type;
    if (entry.group === "shadow") {
      out.$description = "CSS box-shadow string, not expanded to a DTCG shadow object.";
    }
    return out;
  };
  for (const entry of base) {
    root[entry.group] ??= {};
    root[entry.group]![entry.name] = token(entry);
  }
  // Themed values attach to the default token when there is one; otherwise they stand alone.
  for (const [theme, list] of themes) {
    if (theme === undefined) continue;
    for (const entry of list) {
      root[entry.group] ??= {};
      const existing = root[entry.group]![entry.name] ?? { ...token(entry), $extensions: {} };
      const extensions = ((existing.$extensions as Record<string, unknown> | undefined) ??= {});
      const own = (extensions["dev.lyre.design"] ??= { themes: {} }) as {
        themes: Record<string, unknown>;
      };
      own.themes[theme] = dtcgValue(entry);
      root[entry.group]![entry.name] = existing;
    }
  }
  return `${JSON.stringify(root, null, 2)}\n`;
}

const FILES: Record<TokenExportFormat, { fileName: string; mediaType: string }> = {
  css: { fileName: "tokens.css", mediaType: "text/css;charset=utf-8" },
  tailwind: { fileName: "theme.css", mediaType: "text/css;charset=utf-8" },
  dtcg: { fileName: "tokens.json", mediaType: "application/json;charset=utf-8" },
};

/** Write already extracted tokens in one format. Throws TOKEN_EXPORT_NO_TOKENS when none can be written. */
export function exportTokens(tokens: ExtractedTokens, format: TokenExportFormat): TokenExport {
  const { entries, skipped } = usable(tokens);
  if (entries.length === 0) {
    throw new Error(
      `${TOKEN_EXPORT_NO_TOKENS}: There are no colour, type, spacing, radius or shadow tokens to export.`,
    );
  }
  const warnings = [...tokens.warnings];
  if (skipped > 0) {
    warnings.push({
      code: "export.skipped",
      message: `${skipped} token${skipped === 1 ? " was" : "s were"} left out because the name or value is not safe to write.`,
    });
  }
  if (tokens.truncated) {
    warnings.push({
      code: "export.truncated",
      message: "The source had more tokens than the limit; the export is partial.",
    });
  }
  const content =
    format === "css"
      ? toCss(entries)
      : format === "tailwind"
        ? toTailwind(entries)
        : toDtcg(entries);
  return {
    format,
    ...FILES[format],
    content,
    count: new Set(entries.map((entry) => `${entry.group}:${entry.name}`)).size,
    warnings,
  };
}

/** CSS of every `<style>` element, in document order. */
export function styleSheetsOf(html: string): string {
  const root = scanHtml(html);
  const parts: string[] = [];
  for (const element of allElements(root)) {
    if (element.tag === "style" && element.closeStart >= 0) {
      parts.push(html.slice(element.startTagEnd, element.closeStart));
    }
  }
  return parts.join("\n");
}

/** Tokens declared by a design's own stylesheets (CSS custom properties, including Tailwind `@theme`). */
export function tokensOfDesign(html: string): ExtractedTokens {
  return extractDesignTokens(styleSheetsOf(html), "css");
}

/** Export a design's own tokens. */
export function exportDesignTokens(html: string, format: TokenExportFormat): TokenExport {
  return exportTokens(tokensOfDesign(html), format);
}

/** Export tokens from pasted text of any format `extractDesignTokens` reads. */
export function exportTokenSource(source: string, format: TokenExportFormat): TokenExport {
  return exportTokens(extractDesignTokens(source, "auto"), format);
}
