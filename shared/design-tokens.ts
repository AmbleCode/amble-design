/**
 * Design token extraction from pasted text: CSS custom properties (including Tailwind v4 `@theme`),
 * a Tailwind config object, or Design Tokens (DTCG) JSON. Original Amble code, written against the
 * public formats. It is pure text in, data out: nothing is executed, imported, fetched or read
 * from disk, so a hostile config can at worst produce warnings.
 */

export type TokenCategory =
  | "color"
  | "fontFamily"
  | "fontSize"
  | "fontWeight"
  | "lineHeight"
  | "letterSpacing"
  | "spacing"
  | "radius"
  | "shadow"
  | "other";

export type TokenFormat = "css" | "tailwind" | "dtcg";

export interface TokenEntry {
  name: string;
  /** The value as written, with `var()` references resolved when they could be. */
  value: string;
  /** Lowercase `#rrggbb` (or `#rrggbbaa`) for colours the extractor could convert. */
  hex?: string;
  /** A theme other than the default, for example `.dark` or `[data-theme="night"]`. */
  theme?: string;
}

export interface TypographyEntry extends TokenEntry {
  property: "fontFamily" | "fontSize" | "fontWeight" | "lineHeight" | "letterSpacing";
}

export interface TokenWarning {
  code: string;
  message: string;
  path?: string;
}

export interface ExtractedTokens {
  format: TokenFormat;
  colors: TokenEntry[];
  typography: TypographyEntry[];
  spacing: TokenEntry[];
  radii: TokenEntry[];
  shadows: TokenEntry[];
  /** Tokens read but not classified (breakpoints, durations, z-index, and so on). */
  otherCount: number;
  warnings: TokenWarning[];
  truncated: boolean;
  /** A DESIGN.md frontmatter block built from the default-theme tokens, ready to merge. */
  designMdFrontmatter: string;
  /** What to do next, for the agent that called the extractor. */
  nextStep: string;
}

export const TOKEN_SOURCE_MAX_CHARS = 512_000;
export const TOKEN_MAX_ENTRIES = 2_000;
const MAX_WARNINGS = 40;
const SNIPPET_LIMIT = 60;

const NEXT_STEP =
  "Merge designMdFrontmatter into the workspace DESIGN.md (get_workspace_design_system, edit, then set_workspace_design_system), describe where each colour, type size and radius is used in the prose sections, then run validate_design_md. Use the token names exactly so designs can reference them.";

class Collector {
  readonly colors: TokenEntry[] = [];
  readonly typography: TypographyEntry[] = [];
  readonly spacing: TokenEntry[] = [];
  readonly radii: TokenEntry[] = [];
  readonly shadows: TokenEntry[] = [];
  otherCount = 0;
  truncated = false;
  readonly warnings: TokenWarning[] = [];
  private total = 0;

  warn(code: string, message: string, path?: string): void {
    if (this.warnings.length < MAX_WARNINGS)
      this.warnings.push(path ? { code, message, path } : { code, message });
  }

  add(category: TokenCategory, entry: TokenEntry): void {
    if (this.total >= TOKEN_MAX_ENTRIES) {
      this.truncated = true;
      return;
    }
    this.total += 1;
    const typed = (property: TypographyEntry["property"]) =>
      this.typography.push({ ...entry, property });
    switch (category) {
      case "color":
        this.colors.push(entry);
        break;
      case "fontFamily":
      case "fontSize":
      case "fontWeight":
      case "lineHeight":
      case "letterSpacing":
        typed(category);
        break;
      case "spacing":
        this.spacing.push(entry);
        break;
      case "radius":
        this.radii.push(entry);
        break;
      case "shadow":
        this.shadows.push(entry);
        break;
      default:
        this.otherCount += 1;
    }
  }

  finish(format: TokenFormat): ExtractedTokens {
    return {
      format,
      colors: this.colors,
      typography: this.typography,
      spacing: this.spacing,
      radii: this.radii,
      shadows: this.shadows,
      otherCount: this.otherCount,
      warnings: this.warnings,
      truncated: this.truncated,
      designMdFrontmatter: buildFrontmatter(this),
      nextStep: NEXT_STEP,
    };
  }
}

// ---------------------------------------------------------------------------------------------
// Colour helpers

const NAMED_COLORS = new Set(["transparent", "currentcolor", "white", "black"]);

export function looksLikeColor(value: string): boolean {
  const text = value.trim().toLowerCase();
  return (
    /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/u.test(text) ||
    /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/u.test(text) ||
    NAMED_COLORS.has(text)
  );
}

const hex2 = (value: number): string =>
  Math.round(Math.min(255, Math.max(0, value)))
    .toString(16)
    .padStart(2, "0");

function channel(text: string, scale: number): number | null {
  const value = text.trim();
  if (value === "none") return 0;
  // A plain number or a percentage; `parseFloat` alone would also accept "1deg" or "5abc".
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)%?$/u.test(value)) return null;
  const number = Number.parseFloat(value);
  return value.endsWith("%") ? (number / 100) * scale : number;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = (((h % 360) + 360) % 360) / 360;
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const part = (offset: number) => {
    let t = hue + offset;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [part(1 / 3) * 255, part(0) * 255, part(-1 / 3) * 255];
}

/** A CSS hue as degrees: a bare number or one with a `deg`, `grad`, `rad` or `turn` unit. */
function hueDegrees(text: string): number | null {
  const match = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(deg|grad|rad|turn)?$/u.exec(text.trim());
  if (!match) return text.trim() === "none" ? 0 : null;
  const value = Number.parseFloat(match[1]);
  switch (match[2]) {
    case "grad":
      return value * 0.9;
    case "rad":
      return (value * 180) / Math.PI;
    case "turn":
      return value * 360;
    default:
      return value;
  }
}

/** `#rrggbb` (or `#rrggbbaa` when translucent) for hex, rgb() and hsl() colours; null otherwise. */
export function toHex(value: string): string | null {
  const text = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/u.exec(text);
  if (hex) {
    let digits = hex[1];
    if (digits.length <= 4) digits = [...digits].map((char) => char + char).join("");
    return digits.length === 8 && digits.endsWith("ff") ? `#${digits.slice(0, 6)}` : `#${digits}`;
  }
  const fn = /^(rgba?|hsla?)\(\s*([^)]*)\)$/u.exec(text);
  if (!fn) return null;
  const parts = fn[2].split(/[\s,/]+/u).filter(Boolean);
  if (parts.length < 3 || parts.length > 4) return null;
  const alphaPart = parts[3] === undefined ? 1 : channel(parts[3], 1);
  if (alphaPart === null) return null;
  let rgb: [number, number, number] | null = null;
  if (fn[1].startsWith("rgb")) {
    const [r, g, b] = [channel(parts[0], 255), channel(parts[1], 255), channel(parts[2], 255)];
    if (r !== null && g !== null && b !== null) rgb = [r, g, b];
  } else {
    const h = hueDegrees(parts[0]);
    // Saturation and lightness are percentages in hsl(); a bare number is not a valid colour.
    const s = parts[1].endsWith("%") ? channel(parts[1], 1) : null;
    const l = parts[2].endsWith("%") ? channel(parts[2], 1) : null;
    if (h !== null && s !== null && l !== null) rgb = hslToRgb(h, s, l);
  }
  if (!rgb) return null;
  const body = `#${hex2(rgb[0])}${hex2(rgb[1])}${hex2(rgb[2])}`;
  return alphaPart >= 1 ? body : `${body}${hex2(alphaPart * 255)}`;
}

// ---------------------------------------------------------------------------------------------
// Classification

const LENGTH = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em|%|vh|vw|ch|ex|pt|cm|mm|in)?$/iu;

/** Decide what a named token is, from its name first and its value second. */
export function classifyToken(rawName: string, value: string): TokenCategory {
  // camelCase path segments (`typography.fontSize.sm` from DTCG) read as kebab-case words.
  const name = rawName
    .replace(/^--/u, "")
    .replace(/([a-z0-9])([A-Z])/gu, "$1-$2")
    .toLowerCase();
  const text = value.trim();
  // Tailwind v4 sub-properties (`--font-sans--font-feature-settings`) modify a token, they are not one.
  if (name.includes("--")) return "other";
  if (/font-weight|(^|-)weight(-|$)/u.test(name)) return "fontWeight";
  if (
    /font-family|font-(sans|serif|mono|display|body|heading|text)\b|typeface|font-stack/u.test(name)
  )
    return "fontFamily";
  if (/^font-[a-z0-9-]+$/u.test(name) && /["',]/u.test(text) && !looksLikeColor(text))
    return "fontFamily";
  if (/line-height|(^|-)leading(-|$)|(^|-)lh(-|$)/u.test(name)) return "lineHeight";
  if (/letter-spacing|(^|-)tracking(-|$)/u.test(name)) return "letterSpacing";
  if (/font-size|text-size|(^|-)fs(-|$)/u.test(name)) return "fontSize";
  if (
    /^text-(?:[a-z0-9]+)$/u.test(name) &&
    !/^text-(?:color|primary|secondary|muted|foreground|inverse|on-|default|link|accent)/u.test(
      name,
    ) &&
    LENGTH.test(text)
  )
    return "fontSize";
  if (/radius|rounded|(^|-)corner(s)?(-|$)/u.test(name)) return "radius";
  if (/shadow|elevation|(^|-)elev(-|$)/u.test(name)) return "shadow";
  if (/(^|-)(spacing|space|gap|gutter|padding|margin|inset|indent)(-|$)/u.test(name))
    return "spacing";
  if (
    /(^|-)(breakpoint|screen|z|z-index|duration|delay|ease|easing|opacity|aspect|container|blur)(-|$)/u.test(
      name,
    )
  )
    return "other";
  if (looksLikeColor(text)) return "color";
  if (/color/u.test(name) && !LENGTH.test(text)) return "color";
  if (
    /(^|-)(bg|fg|background|foreground|brand|accent|primary|secondary|surface|border|ring|fill|stroke|muted|danger|success|warning|error|info)(-|$)/u.test(
      name,
    ) &&
    /var\(|gradient/u.test(text)
  )
    return "color";
  return "other";
}

function entryFor(
  name: string,
  value: string,
  category: TokenCategory,
  theme?: string,
): TokenEntry {
  const entry: TokenEntry = { name, value };
  if (category === "color") {
    const hex = toHex(value);
    if (hex) entry.hex = hex;
  }
  if (theme) entry.theme = theme;
  return entry;
}

// ---------------------------------------------------------------------------------------------
// CSS

interface Declaration {
  name: string;
  value: string;
  theme: string;
}

const ROOT_SELECTOR = /^(?::root|html|:host|body|@theme(?:\s+\w+)*|\*)$/iu;
const THEME_SELECTOR =
  /^(?:(?::root|html|body)?\[data-[\w-]+[^\]]*\]|\.(?:dark|light|theme-[\w-]+)|:root\.(?:dark|light)|html\.(?:dark|light)|(?::root|html|body)?\[class[^\]]*\])/iu;

function scanCss(css: string): { declarations: Declaration[]; ignored: number } {
  const declarations: Declaration[] = [];
  let ignored = 0;
  const text = css.replace(/\/\*[\s\S]*?\*\//gu, " ");
  let index = 0;

  function readStatement(): { prelude: string; end: "{" | ";" | "}" | "eof" } {
    let depth = 0;
    let quote = "";
    const start = index;
    while (index < text.length) {
      const char = text[index];
      if (quote) {
        if (char === "\\") index += 1;
        else if (char === quote) quote = "";
      } else if (char === '"' || char === "'") quote = char;
      else if (char === "(") depth += 1;
      else if (char === ")") depth = Math.max(0, depth - 1);
      else if (depth === 0 && (char === "{" || char === ";" || char === "}")) {
        const prelude = text.slice(start, index);
        index += char === "}" ? 0 : 1;
        return { prelude, end: char };
      }
      index += 1;
    }
    return { prelude: text.slice(start), end: "eof" };
  }

  function themeFor(chain: readonly string[]): string | null {
    const selector = [...chain]
      .toReversed()
      .find(
        (entry) =>
          !entry.startsWith("@media") &&
          !entry.startsWith("@supports") &&
          !entry.startsWith("@layer") &&
          !entry.startsWith("@container"),
      );
    const dark = chain.some((entry) => /prefers-color-scheme\s*:\s*dark/iu.test(entry));
    if (selector === undefined) return dark ? "dark" : "";
    const clean = selector.trim().replace(/\s+/gu, " ");
    const parts = clean.split(",").map((part) => part.trim());
    if (parts.every((part) => ROOT_SELECTOR.test(part))) return dark ? "dark" : "";
    if (parts.some((part) => THEME_SELECTOR.test(part))) return clean.slice(0, 60);
    return null;
  }

  function parseBlock(chain: string[], depth: number): void {
    const skipBlock = () => {
      let open = 1;
      while (index < text.length && open > 0) {
        if (text[index] === "{") open += 1;
        if (text[index] === "}") open -= 1;
        index += 1;
      }
    };
    while (index < text.length) {
      if (text[index] === "}") {
        index += 1;
        if (chain.length > 0) return;
        continue;
      }
      const { prelude, end } = readStatement();
      const trimmed = prelude.trim();
      if (end === "{") {
        if (depth < 12) parseBlock([...chain, trimmed], depth + 1);
        else skipBlock();
      } else if (trimmed.startsWith("--")) {
        const colon = trimmed.indexOf(":");
        if (colon > 2) {
          const theme = themeFor(chain);
          if (theme === null) ignored += 1;
          else {
            declarations.push({
              name: trimmed.slice(2, colon).trim(),
              value: trimmed
                .slice(colon + 1)
                .replace(/\s*!important\s*$/iu, "")
                .trim(),
              theme,
            });
          }
        }
      }
      if (end === "eof") return;
    }
  }

  parseBlock([], 0);
  return { declarations, ignored };
}

function resolveVars(
  value: string,
  scoped: ReadonlyMap<string, string>,
  fallback: ReadonlyMap<string, string>,
): { text: string; unresolved: boolean } {
  let current = value;
  let unresolved = false;
  for (let round = 0; round < 8 && /var\(/u.test(current); round += 1) {
    const next = current.replace(
      /var\(\s*--([\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/gu,
      (_whole, name: string, alt?: string) => {
        const found = scoped.get(name) ?? fallback.get(name);
        if (found !== undefined) return found;
        if (alt !== undefined) return alt.trim();
        unresolved = true;
        return `var(--${name})`;
      },
    );
    if (next === current) break;
    current = next;
  }
  if (/var\(/u.test(current)) unresolved = true;
  return { text: current, unresolved };
}

function extractCss(source: string, collector: Collector): void {
  const { declarations, ignored } = scanCss(source);
  if (ignored > 0) {
    collector.warn(
      "css.scoped-ignored",
      `${ignored} custom properties inside component selectors were ignored; only :root, html, @theme and theme selectors are read.`,
    );
  }
  if (declarations.length === 0) {
    collector.warn(
      "css.none",
      "No CSS custom properties (--name: value) found in :root, html, @theme or theme selectors.",
    );
    return;
  }
  const defaults = new Map<string, string>();
  const perTheme = new Map<string, Map<string, string>>();
  for (const declaration of declarations) {
    if (declaration.theme === "") defaults.set(declaration.name, declaration.value);
    else {
      const map = perTheme.get(declaration.theme) ?? new Map<string, string>();
      map.set(declaration.name, declaration.value);
      perTheme.set(declaration.theme, map);
    }
  }
  const seen = new Set<string>();
  for (const declaration of declarations) {
    const key = `${declaration.theme}|${declaration.name}`;
    const scoped =
      declaration.theme === ""
        ? defaults
        : (perTheme.get(declaration.theme) ?? new Map<string, string>());
    // The cascade keeps the last declaration; skip earlier duplicates.
    if (scoped.get(declaration.name) !== declaration.value || seen.has(key)) continue;
    seen.add(key);
    const { text, unresolved } = resolveVars(declaration.value, scoped, defaults);
    if (unresolved)
      collector.warn(
        "css.unresolved-var",
        `--${declaration.name} references a variable that is not defined in the text.`,
        declaration.name,
      );
    const category = classifyToken(declaration.name, text);
    collector.add(
      category,
      entryFor(declaration.name, text, category, declaration.theme || undefined),
    );
    if (category === "color" && !toHex(text) && !/gradient|var\(/iu.test(text)) {
      collector.warn(
        "color.unconverted",
        `${declaration.name}: "${text}" is kept as written; only hex, rgb() and hsl() convert to hex.`,
        declaration.name,
      );
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Tailwind config (JavaScript object literal, parsed, never evaluated)

const OPAQUE = Symbol("opaque");
type JsValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | typeof OPAQUE
  | JsValue[]
  | { [key: string]: JsValue };

class LiteralReader {
  private position: number;
  constructor(
    private readonly source: string,
    start: number,
  ) {
    this.position = start;
  }

  private skip(): void {
    for (;;) {
      const char = this.source[this.position];
      if (char !== undefined && /\s/u.test(char)) this.position += 1;
      else if (this.source.startsWith("//", this.position)) {
        const end = this.source.indexOf("\n", this.position);
        this.position = end < 0 ? this.source.length : end + 1;
      } else if (this.source.startsWith("/*", this.position)) {
        const end = this.source.indexOf("*/", this.position + 2);
        this.position = end < 0 ? this.source.length : end + 2;
      } else return;
    }
  }

  private readString(): { text: string; dynamic: boolean } {
    const quote = this.source[this.position];
    let text = "";
    let dynamic = false;
    this.position += 1;
    while (this.position < this.source.length) {
      const char = this.source[this.position];
      if (char === "\\") {
        text += this.source[this.position + 1] ?? "";
        this.position += 2;
        continue;
      }
      if (char === quote) {
        this.position += 1;
        return { text, dynamic };
      }
      if (quote === "`" && char === "$" && this.source[this.position + 1] === "{") dynamic = true;
      text += char;
      this.position += 1;
    }
    return { text, dynamic };
  }

  /** Consume the rest of an expression we do not interpret, up to a top-level `,`, `}` or `]`. */
  private skipExpression(): void {
    let depth = 0;
    while (this.position < this.source.length) {
      this.skip();
      const char = this.source[this.position];
      if (char === undefined) return;
      if (char === '"' || char === "'" || char === "`") {
        this.readString();
        continue;
      }
      if (char === "(" || char === "[" || char === "{") depth += 1;
      else if (char === ")" || char === "]" || char === "}") {
        if (depth === 0) return;
        depth -= 1;
      } else if (char === "," && depth === 0) return;
      this.position += 1;
    }
  }

  value(depth: number): JsValue {
    this.skip();
    const char = this.source[this.position];
    if (depth > 16 || char === undefined) {
      this.skipExpression();
      return OPAQUE;
    }
    let result: JsValue = OPAQUE;
    if (char === "{") result = this.object(depth);
    else if (char === "[") result = this.array(depth);
    else if (char === '"' || char === "'" || char === "`") {
      const { text, dynamic } = this.readString();
      result = dynamic ? OPAQUE : text;
    } else {
      const number = /^-?(?:\d+(?:\.\d+)?|\.\d+)/u.exec(
        this.source.slice(this.position, this.position + 32),
      );
      const word = /^[A-Za-z_$][\w$]*/u.exec(this.source.slice(this.position, this.position + 16));
      if (number) {
        this.position += number[0].length;
        result = Number(number[0]);
      } else if (word && ["true", "false", "null"].includes(word[0])) {
        this.position += word[0].length;
        result = word[0] === "true" ? true : word[0] === "false" ? false : null;
      }
    }
    this.skip();
    const next = this.source[this.position];
    if (next !== undefined && next !== "," && next !== "}" && next !== "]") {
      this.skipExpression();
      return OPAQUE;
    }
    return result;
  }

  private object(depth: number): JsValue {
    const result: { [key: string]: JsValue } = {};
    this.position += 1;
    for (;;) {
      this.skip();
      const char = this.source[this.position];
      if (char === undefined) return result;
      if (char === "}") {
        this.position += 1;
        return result;
      }
      if (char === ",") {
        this.position += 1;
        continue;
      }
      let key: string | null = null;
      if (char === '"' || char === "'") key = this.readString().text;
      else if (char === "[") {
        this.skipExpression();
        this.position += this.source[this.position] === "]" ? 1 : 0;
      } else if (this.source.startsWith("...", this.position)) {
        this.position += 3;
        this.skipExpression();
        result["..."] = OPAQUE;
        continue;
      } else {
        const match = /^[\w$.-]+/u.exec(this.source.slice(this.position, this.position + 120));
        if (!match) {
          this.position += 1;
          continue;
        }
        key = match[0];
        this.position += key.length;
      }
      this.skip();
      if (this.source[this.position] === ":") {
        this.position += 1;
        const value = this.value(depth + 1);
        if (key !== null) result[key] = value;
      } else {
        // Shorthand property or method: not a literal.
        this.skipExpression();
        if (key !== null) result[key] = OPAQUE;
      }
    }
  }

  private array(depth: number): JsValue {
    const result: JsValue[] = [];
    this.position += 1;
    for (;;) {
      this.skip();
      const char = this.source[this.position];
      if (char === undefined) return result;
      if (char === "]") {
        this.position += 1;
        return result;
      }
      if (char === ",") {
        this.position += 1;
        continue;
      }
      result.push(this.value(depth + 1));
    }
  }
}

function isObject(value: JsValue): value is { [key: string]: JsValue } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function flatten(
  value: JsValue,
  prefix: string,
  out: { name: string; value: JsValue }[],
  depth = 0,
): void {
  if (isObject(value) && depth < 8) {
    for (const [key, child] of Object.entries(value)) {
      if (key === "...") {
        out.push({ name: prefix || "(spread)", value: OPAQUE });
        continue;
      }
      const name = key === "DEFAULT" ? prefix : prefix ? `${prefix}-${key}` : key;
      flatten(child, name, out, depth + 1);
    }
    return;
  }
  out.push({ name: prefix, value });
}

const TAILWIND_GROUPS: readonly { key: string; category: TokenCategory }[] = [
  { key: "colors", category: "color" },
  { key: "fontFamily", category: "fontFamily" },
  { key: "fontSize", category: "fontSize" },
  { key: "fontWeight", category: "fontWeight" },
  { key: "lineHeight", category: "lineHeight" },
  { key: "letterSpacing", category: "letterSpacing" },
  { key: "spacing", category: "spacing" },
  { key: "borderRadius", category: "radius" },
  { key: "boxShadow", category: "shadow" },
];

function stringOf(value: JsValue): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return null;
}

function extractTailwind(source: string, collector: Collector): void {
  const match = /\btheme\s*:\s*\{/u.exec(source);
  if (!match) {
    collector.warn(
      "tailwind.no-theme",
      "No `theme: { ... }` object found in the Tailwind config text.",
    );
    return;
  }
  const reader = new LiteralReader(source, match.index + match[0].length - 1);
  const theme = reader.value(0);
  if (!isObject(theme)) {
    collector.warn(
      "tailwind.theme-not-literal",
      "The `theme` value is not an object literal, so it was not read.",
    );
    return;
  }
  const extend = isObject(theme.extend) ? theme.extend : {};
  for (const group of TAILWIND_GROUPS) {
    const sources: { origin: string; value: JsValue }[] = [
      { origin: "theme", value: theme[group.key] },
      { origin: "theme.extend", value: extend[group.key] },
    ];
    for (const { origin, value } of sources) {
      if (value === undefined) continue;
      if (value === OPAQUE) {
        collector.warn(
          "tailwind.opaque",
          `${origin}.${group.key} is computed (function, import or spread) and was not read.`,
          `${origin}.${group.key}`,
        );
        continue;
      }
      const flat: { name: string; value: JsValue }[] = [];
      flatten(value, "", flat);
      const addFontSizeItem = (name: string, items: JsValue[]) => {
        const size = stringOf(items[0]);
        if (size) collector.add("fontSize", entryFor(name, size, "fontSize"));
        addFontSizeDetail(name, items[1]);
      };
      const addPartsItem = (name: string, items: JsValue[], category: TokenCategory) => {
        const parts = items.map(stringOf).filter((part): part is string => part !== null);
        if (parts.length === 0) return;
        collector.add(
          category,
          entryFor(
            name,
            parts
              .map((part) => (/\s/u.test(part) && !/^["']/u.test(part) ? `"${part}"` : part))
              .join(", "),
            category,
          ),
        );
      };
      const addFontSizeDetail = (name: string, detail: JsValue) => {
        if (isObject(detail)) {
          const lineHeight = stringOf(detail.lineHeight);
          if (lineHeight) collector.add("lineHeight", entryFor(name, lineHeight, "lineHeight"));
          const tracking = stringOf(detail.letterSpacing);
          if (tracking) collector.add("letterSpacing", entryFor(name, tracking, "letterSpacing"));
        } else if (stringOf(detail))
          collector.add("lineHeight", entryFor(name, stringOf(detail)!, "lineHeight"));
      };
      for (const item of flat) {
        if (!item.name && group.category !== "spacing") continue;
        const path = `${origin}.${group.key}.${item.name}`;
        if (item.value === OPAQUE) {
          collector.warn(
            "tailwind.opaque",
            `${path} is computed (function, import or spread) and was not read.`,
            path,
          );
          continue;
        }
        if (group.category === "fontSize" && Array.isArray(item.value)) {
          addFontSizeItem(item.name, item.value);
          continue;
        }
        if (Array.isArray(item.value)) {
          addPartsItem(item.name, item.value, group.category);
          continue;
        }
        const value2 = stringOf(item.value);
        if (value2 === null) continue;
        collector.add(group.category, entryFor(item.name || "base", value2, group.category));
      }
    }
  }
  if (
    collector.colors.length +
      collector.typography.length +
      collector.spacing.length +
      collector.radii.length +
      collector.shadows.length ===
    0
  ) {
    collector.warn(
      "tailwind.empty",
      "The theme object had no readable colours, fonts, spacing, radii or shadows.",
    );
  }
}

// ---------------------------------------------------------------------------------------------
// Design Tokens Community Group JSON

function dtcgColor(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    if (typeof record.hex === "string") return record.hex;
    const components = record.components;
    if (
      Array.isArray(components) &&
      components.length >= 3 &&
      components.every((part) => typeof part === "number")
    ) {
      const space = String(record.colorSpace ?? "srgb");
      const alpha = typeof record.alpha === "number" ? record.alpha : 1;
      if (space === "srgb") {
        const [r, g, b] = components as number[];
        const body = `#${hex2(r * 255)}${hex2(g * 255)}${hex2(b * 255)}`;
        return alpha >= 1 ? body : `${body}${hex2(alpha * 255)}`;
      }
    }
  }
  return null;
}

function dtcgDimension(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    if (typeof record.value === "number" && typeof record.unit === "string")
      return `${record.value}${record.unit}`;
  }
  return null;
}

function dtcgScalar(type: string, value: unknown): string | null {
  switch (type) {
    case "color":
      return dtcgColor(value);
    case "dimension":
      return dtcgDimension(value);
    case "fontFamily":
      return Array.isArray(value)
        ? value.filter((part) => typeof part === "string").join(", ")
        : typeof value === "string"
          ? value
          : null;
    case "fontWeight":
    case "number":
    case "duration":
      return typeof value === "number" || typeof value === "string" ? String(value) : null;
    default:
      return typeof value === "string" || typeof value === "number" ? String(value) : null;
  }
}

function dtcgCategory(type: string, name: string, value: string): TokenCategory {
  switch (type) {
    case "color":
      return "color";
    case "fontFamily":
      return "fontFamily";
    case "fontWeight":
      return "fontWeight";
    case "shadow":
      return "shadow";
    case "dimension":
    case "number": {
      const byName = classifyToken(name, value);
      if (byName !== "other" && byName !== "color") return byName;
      return type === "dimension" && /(size|space|gap|padding|margin)/iu.test(name)
        ? "spacing"
        : "other";
    }
    default:
      return "other";
  }
}

function extractDtcg(source: string, collector: Collector): void {
  let json: unknown;
  try {
    json = JSON.parse(source);
  } catch (cause) {
    collector.warn(
      "dtcg.invalid-json",
      `The text is not valid JSON: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
    return;
  }
  if (typeof json !== "object" || json === null) {
    collector.warn("dtcg.not-object", "Design tokens JSON must be an object.");
    return;
  }
  const record = json as Record<string, unknown>;
  // A compiled design-tokens.json lists tokens as an array of { name, value, type }.
  if (Array.isArray(record.tokens)) {
    for (const item of record.tokens.slice(0, TOKEN_MAX_ENTRIES)) {
      if (typeof item !== "object" || item === null) continue;
      const token = item as Record<string, unknown>;
      if (typeof token.name !== "string" || typeof token.value !== "string") continue;
      const category = classifyToken(token.name, token.value);
      collector.add(category, entryFor(token.name.replace(/^--/u, ""), token.value, category));
    }
    return;
  }

  const lookup = new Map<string, { type: string; value: unknown }>();
  const tokens: { path: string; type: string; value: unknown }[] = [];
  const walk = (node: unknown, path: string[], inherited: string, depth: number): void => {
    if (typeof node !== "object" || node === null || depth > 16) return;
    const object = node as Record<string, unknown>;
    const type = typeof object.$type === "string" ? object.$type : inherited;
    if ("$value" in object) {
      const joined = path.join(".");
      lookup.set(joined, { type, value: object.$value });
      tokens.push({ path: joined, type, value: object.$value });
      return;
    }
    for (const [key, child] of Object.entries(object)) {
      if (key.startsWith("$")) continue;
      walk(child, [...path, key], type, depth + 1);
    }
  };
  walk(record, [], "", 0);
  if (tokens.length === 0) {
    collector.warn("dtcg.none", 'No tokens with a "$value" found.');
    return;
  }

  const resolve = (
    value: unknown,
    type: string,
    seen: Set<string>,
  ): { type: string; value: unknown } | null => {
    if (typeof value === "string" && /^\{[^{}]+\}$/u.test(value)) {
      const target = value.slice(1, -1);
      const found = lookup.get(target);
      if (!found || seen.has(target) || seen.size > 8) return null;
      seen.add(target);
      return resolve(found.value, found.type || type, seen);
    }
    return { type, value };
  };

  for (const token of tokens) {
    const resolved = resolve(token.value, token.type, new Set([token.path]));
    if (!resolved) {
      collector.warn(
        "dtcg.unresolved-alias",
        `${token.path} points at an alias that does not resolve.`,
        token.path,
      );
      continue;
    }
    const name = token.path.replace(/\./gu, "-");
    if (
      resolved.type === "typography" &&
      typeof resolved.value === "object" &&
      resolved.value !== null
    ) {
      const composite = resolved.value as Record<string, unknown>;
      const parts: [string, TokenCategory, string][] = [
        ["fontFamily", "fontFamily", "fontFamily"],
        ["fontSize", "fontSize", "dimension"],
        ["fontWeight", "fontWeight", "fontWeight"],
        ["lineHeight", "lineHeight", "number"],
        ["letterSpacing", "letterSpacing", "dimension"],
      ];
      for (const [key, category, type] of parts) {
        const inner = resolve(composite[key], type, new Set());
        const textValue = inner ? dtcgScalar(inner.type || type, inner.value) : null;
        if (textValue) collector.add(category, entryFor(name, textValue, category));
      }
      continue;
    }
    const textValue = dtcgScalar(resolved.type, resolved.value);
    if (textValue === null) {
      collector.add("other", { name, value: "" });
      continue;
    }
    const category = dtcgCategory(resolved.type, name, textValue);
    collector.add(category, entryFor(name, textValue, category));
  }
}

// ---------------------------------------------------------------------------------------------
// DESIGN.md frontmatter

function keyName(name: string): string {
  const key = name
    .toLowerCase()
    .replace(/[^a-z0-9.]+/gu, "-")
    .replace(/^-+|-+$/gu, "");
  return key || "token";
}

const SNIPPET_DIMENSION = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|em|rem)$/iu;

function buildFrontmatter(collector: Collector): string {
  const lines = ["---", 'name: "Extracted tokens"'];
  const taken = new Set<string>();
  const unique = (name: string): string => {
    const base = keyName(name);
    let key = base;
    for (let index = 2; taken.has(key); index += 1) key = `${base}-${index}`;
    taken.add(key);
    return key;
  };

  const colors = collector.colors
    .filter((entry) => !entry.theme && entry.hex && /^#(?:[0-9a-f]{6})$/u.test(entry.hex))
    .slice(0, SNIPPET_LIMIT);
  if (colors.length > 0) {
    taken.clear();
    lines.push(
      "colors:",
      ...colors.map(
        (entry) => `  ${JSON.stringify(unique(entry.name))}: ${JSON.stringify(entry.hex)}`,
      ),
    );
  }
  const families = collector.typography
    .filter((entry) => entry.property === "fontFamily" && !entry.theme)
    .slice(0, SNIPPET_LIMIT);
  if (families.length > 0) {
    taken.clear();
    lines.push("typography:");
    for (const entry of families) {
      lines.push(
        `  ${JSON.stringify(unique(entry.name))}:`,
        `    fontFamily: ${JSON.stringify(entry.value)}`,
      );
    }
  }
  const dimensions = (entries: readonly TokenEntry[], allowNumbers: boolean): string[] => {
    taken.clear();
    return entries
      .filter(
        (entry) =>
          !entry.theme &&
          (SNIPPET_DIMENSION.test(entry.value) ||
            entry.value === "0" ||
            (allowNumbers && /^\d+(?:\.\d+)?$/u.test(entry.value))),
      )
      .slice(0, SNIPPET_LIMIT)
      .map(
        (entry) =>
          `  ${JSON.stringify(unique(entry.name))}: ${SNIPPET_DIMENSION.test(entry.value) || entry.value === "0" ? JSON.stringify(entry.value) : entry.value}`,
      );
  };
  const rounded = dimensions(collector.radii, false);
  if (rounded.length > 0) lines.push("rounded:", ...rounded);
  const spacing = dimensions(collector.spacing, true);
  if (spacing.length > 0) lines.push("spacing:", ...spacing);
  lines.push("---");
  return `${lines.join("\n")}\n`;
}

// ---------------------------------------------------------------------------------------------

export function detectTokenFormat(source: string): TokenFormat {
  const trimmed = source.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      JSON.parse(trimmed);
      return "dtcg";
    } catch {
      // Not JSON: a JavaScript config such as `{ theme: {...} }` or CSS.
    }
  }
  if (/--[\w-]+\s*:/u.test(source) && !/module\.exports|export\s+default/u.test(source))
    return "css";
  if (/\btheme\s*:|module\.exports|export\s+default|defineConfig/u.test(source)) return "tailwind";
  return "css";
}

/** Extract normalized tokens. Throws `LYRE_DESIGN_TOKENS_TOO_LARGE` for oversized text. */
export function extractDesignTokens(
  source: string,
  format?: TokenFormat | "auto",
): ExtractedTokens {
  if (source.length > TOKEN_SOURCE_MAX_CHARS) {
    throw new Error(
      `LYRE_DESIGN_TOKENS_TOO_LARGE: Token source is limited to ${TOKEN_SOURCE_MAX_CHARS} characters.`,
    );
  }
  const chosen: TokenFormat = !format || format === "auto" ? detectTokenFormat(source) : format;
  const collector = new Collector();
  if (chosen === "css") extractCss(source, collector);
  else if (chosen === "tailwind") extractTailwind(source, collector);
  else extractDtcg(source, collector);
  return collector.finish(chosen);
}
