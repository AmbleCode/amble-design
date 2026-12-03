/**
 * Tweaks: a design declares values a person may adjust without editing source.
 *
 * Marker format (inside an inline <script> of the stored HTML):
 *
 *   const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*\/{ "accent": "#2563eb", "radius": 12 }/*EDITMODE-END*\/;
 *   const TWEAK_SCHEMA   = /*TWEAK-SCHEMA-BEGIN*\/{ "radius": { "kind": "number", "min": 0, "max": 32 } }/*TWEAK-SCHEMA-END*\/;
 *
 * The marker names, the flat JSON object of string, number or boolean values and the optional
 * schema kinds are the EDITMODE concept (MIT, Copyright (c) 2026 OpenCoworkAI
 * Contributors; see ../LICENSE-open-codesign and ../NOTICE.md). This module is a re-derivation
 * for stored HTML: it never throws on bad markup (the panel shows the reason), validates every
 * patch against the declared keys and ranges, and escapes what it writes so a value can never
 * end the surrounding <script> element or the marker comment.
 *
 * Pure string handling: no DOM, no node modules, so the panel and the server share it.
 */

export type TweakValue = string | number | boolean;
export type TweakValues = Record<string, TweakValue>;

export type TweakSchemaEntry =
  | { kind: "color"; label?: string }
  | { kind: "number"; min?: number; max?: number; step?: number; unit?: string; label?: string }
  | { kind: "enum"; options: string[]; label?: string }
  | { kind: "boolean"; label?: string }
  | { kind: "string"; placeholder?: string; label?: string };

export type TweakSchema = Record<string, TweakSchemaEntry>;

export const TWEAK_MAX_KEYS = 64;
export const TWEAK_MAX_STRING = 400;
export const TWEAK_MAX_OPTIONS = 24;
export const TWEAK_KEY = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/u;
export const TWEAK_ERROR_CODE = "LYRE_DESIGN_TWEAK_INVALID";

const COLOR_HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/iu;
const COLOR_FUNCTION =
  /^(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch)\([0-9a-z.,%\s/+-]{1,80}\)$/iu;
const COLOR_NAME = /^[a-z]{3,24}$/iu;

export function isTweakColor(value: string): boolean {
  const text = value.trim();
  return COLOR_HEX.test(text) || COLOR_FUNCTION.test(text) || COLOR_NAME.test(text);
}

export type TweakControl =
  | { key: string; kind: "color"; label: string; value: string }
  | {
      key: string;
      kind: "number";
      label: string;
      value: number;
      min: number;
      max: number;
      step: number;
      unit: string;
    }
  | { key: string; kind: "enum"; label: string; value: string; options: string[] }
  | { key: string; kind: "boolean"; label: string; value: boolean }
  | { key: string; kind: "string"; label: string; value: string; placeholder: string };

export type TweakParse =
  | { status: "none" }
  | { status: "invalid"; reason: string }
  | { status: "ok"; values: TweakValues; schema: TweakSchema; controls: TweakControl[] };

interface Block {
  start: number;
  end: number;
  innerStart: number;
  innerEnd: number;
}

type MarkerKind = "EDITMODE" | "TWEAK-SCHEMA";

function compact(value: string): string {
  return value.replace(/\s+/gu, "");
}

function findMarker(
  source: string,
  marker: string,
  from: number,
): { start: number; end: number } | null {
  let start = source.indexOf("/*", from);
  while (start >= 0) {
    const end = source.indexOf("*/", start + 2);
    if (end < 0) return null;
    if (compact(source.slice(start + 2, end)) === marker) return { start, end: end + 2 };
    start = source.indexOf("/*", end + 2);
  }
  return null;
}

function findBlock(source: string, kind: MarkerKind): Block | null {
  const begin = findMarker(source, `${kind}-BEGIN`, 0);
  if (!begin) return null;
  const end = findMarker(source, `${kind}-END`, begin.end);
  if (!end) return null;
  return { start: begin.start, end: end.end, innerStart: begin.end, innerEnd: end.start };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function unsafeString(value: string): boolean {
  // Markers and the host <script> must survive a round trip; control characters never belong.
  // eslint-disable-next-line no-control-regex
  return value.length > TWEAK_MAX_STRING || /\/\*|\*\/|[\u0000-\u001f\u007f]/u.test(value);
}

function parseValues(raw: string): { values: TweakValues } | { reason: string } {
  const text = raw.trim();
  if (!text) return { values: {} };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { reason: "The EDITMODE block is not valid JSON." };
  }
  if (!isRecord(parsed)) return { reason: "The EDITMODE block must hold one JSON object." };
  const keys = Object.keys(parsed);
  if (keys.length > TWEAK_MAX_KEYS) {
    return { reason: `The EDITMODE block declares more than ${TWEAK_MAX_KEYS} values.` };
  }
  const values: TweakValues = {};
  for (const key of keys) {
    const value = parsed[key];
    if (!TWEAK_KEY.test(key)) return { reason: `"${key.slice(0, 40)}" is not a valid tweak key.` };
    if (typeof value === "string") {
      if (unsafeString(value)) return { reason: `The value of "${key}" is not allowed.` };
    } else if (typeof value === "number") {
      if (!Number.isFinite(value)) return { reason: `The value of "${key}" is not finite.` };
    } else if (typeof value !== "boolean") {
      return { reason: `"${key}" must be a string, number or boolean.` };
    }
    values[key] = value;
  }
  return { values };
}

function parseEntry(value: unknown): TweakSchemaEntry | null {
  if (!isRecord(value)) return null;
  const label =
    typeof value.label === "string" && value.label.length <= 60 ? { label: value.label } : {};
  switch (value.kind) {
    case "color":
      return { kind: "color", ...label };
    case "boolean":
      return { kind: "boolean", ...label };
    case "string": {
      const placeholder =
        typeof value.placeholder === "string" && value.placeholder.length <= 80
          ? { placeholder: value.placeholder }
          : {};
      return { kind: "string", ...placeholder, ...label };
    }
    case "number": {
      const entry: TweakSchemaEntry & { kind: "number" } = { kind: "number", ...label };
      for (const field of ["min", "max", "step"] as const) {
        if (value[field] === undefined) continue;
        if (!finite(value[field])) return null;
        entry[field] = value[field];
      }
      if (value.unit !== undefined) {
        if (typeof value.unit !== "string" || value.unit.length > 8) return null;
        entry.unit = value.unit;
      }
      if (entry.step !== undefined && entry.step <= 0) return null;
      if (entry.min !== undefined && entry.max !== undefined && entry.min > entry.max) return null;
      return entry;
    }
    case "enum": {
      const options = value.options;
      if (
        !Array.isArray(options) ||
        options.length === 0 ||
        options.length > TWEAK_MAX_OPTIONS ||
        !options.every((option) => typeof option === "string" && option && !unsafeString(option))
      ) {
        return null;
      }
      return { kind: "enum", options: options as string[], ...label };
    }
    default:
      return null;
  }
}

function parseSchema(source: string): { schema: TweakSchema } | { reason: string } {
  const block = findBlock(source, "TWEAK-SCHEMA");
  if (!block) return { schema: {} };
  const text = source.slice(block.innerStart, block.innerEnd).trim();
  if (!text) return { schema: {} };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { reason: "The TWEAK-SCHEMA block is not valid JSON." };
  }
  if (!isRecord(parsed)) return { reason: "The TWEAK-SCHEMA block must hold one JSON object." };
  const schema: TweakSchema = {};
  for (const [key, entry] of Object.entries(parsed)) {
    if (!TWEAK_KEY.test(key)) return { reason: `"${key.slice(0, 40)}" is not a valid tweak key.` };
    const checked = parseEntry(entry);
    if (!checked) return { reason: `The schema entry for "${key}" is not valid.` };
    schema[key] = checked;
  }
  return { schema };
}

/** Spaced words from a camelCase or snake_case key: "accentColor" becomes "Accent color". */
export function tweakLabel(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/gu, "$1 $2")
    .replace(/_+/gu, " ")
    .trim()
    .toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
}

/** Name of the CSS custom property the preview sets for a key: `accentColor` -> `--tweak-accent-color`. */
export function tweakCssName(key: string): string {
  return `--tweak-${key
    .replace(/([a-z0-9])([A-Z])/gu, "$1-$2")
    .replace(/_/gu, "-")
    .toLowerCase()}`;
}

function inferControl(key: string, value: TweakValue): TweakControl {
  const label = tweakLabel(key);
  if (typeof value === "boolean") return { key, kind: "boolean", label, value };
  if (typeof value === "number") {
    const magnitude = Math.abs(value);
    const max = magnitude <= 1 ? 1 : Math.max(10, Math.ceil(magnitude * 2));
    const min = value < 0 ? -max : 0;
    return {
      key,
      kind: "number",
      label,
      value,
      min,
      max,
      step: magnitude <= 1 && !Number.isInteger(value) ? 0.05 : Number.isInteger(value) ? 1 : 0.1,
      unit: "",
    };
  }
  // Named colours ("left", "red") are ambiguous without a schema; only hex and functions infer.
  if (COLOR_HEX.test(value.trim()) || COLOR_FUNCTION.test(value.trim())) {
    return { key, kind: "color", label, value };
  }
  return { key, kind: "string", label, value, placeholder: "" };
}

function controlFor(
  key: string,
  value: TweakValue,
  entry: TweakSchemaEntry | undefined,
): TweakControl {
  const label = entry?.label ?? tweakLabel(key);
  if (entry?.kind === "color" && typeof value === "string") {
    return { key, kind: "color", label, value };
  }
  if (entry?.kind === "boolean" && typeof value === "boolean") {
    return { key, kind: "boolean", label, value };
  }
  if (entry?.kind === "string" && typeof value === "string") {
    return { key, kind: "string", label, value, placeholder: entry.placeholder ?? "" };
  }
  if (entry?.kind === "enum" && typeof value === "string") {
    const options = entry.options.includes(value) ? entry.options : [value, ...entry.options];
    return { key, kind: "enum", label, value, options };
  }
  if (entry?.kind === "number" && typeof value === "number") {
    const min = entry.min ?? Math.min(0, value);
    const max = Math.max(entry.max ?? Math.max(100, value), min);
    return {
      key,
      kind: "number",
      label,
      value,
      min,
      max,
      step: entry.step ?? (Number.isInteger(value) ? 1 : 0.1),
      unit: entry.unit ?? "",
    };
  }
  return { ...inferControl(key, value), label };
}

/** Read the tweak declaration of a stored design. Never throws. */
export function parseTweaks(html: string): TweakParse {
  const block = findBlock(html, "EDITMODE");
  if (!block) return { status: "none" };
  const parsed = parseValues(html.slice(block.innerStart, block.innerEnd));
  if ("reason" in parsed) return { status: "invalid", reason: parsed.reason };
  const schema = parseSchema(html);
  if ("reason" in schema) return { status: "invalid", reason: schema.reason };
  const controls = Object.entries(parsed.values).map(([key, value]) =>
    controlFor(key, value, schema.schema[key]),
  );
  return { status: "ok", values: parsed.values, schema: schema.schema, controls };
}

/** Check one value against its control. Returns an error message, or null when it is allowed. */
export function tweakValueError(control: TweakControl, value: unknown): string | null {
  switch (control.kind) {
    case "boolean":
      return typeof value === "boolean" ? null : `"${control.key}" must be true or false.`;
    case "number":
      if (!finite(value)) return `"${control.key}" must be a number.`;
      if (value < control.min || value > control.max) {
        return `"${control.key}" must be between ${control.min} and ${control.max}.`;
      }
      return null;
    case "enum":
      return typeof value === "string" && control.options.includes(value)
        ? null
        : `"${control.key}" must be one of ${control.options.join(", ")}.`;
    case "color":
      return typeof value === "string" && !unsafeString(value) && isTweakColor(value)
        ? null
        : `"${control.key}" must be a colour such as #2563eb.`;
    case "string":
      return typeof value === "string" && !unsafeString(value)
        ? null
        : `"${control.key}" must be text of at most ${TWEAK_MAX_STRING} characters.`;
  }
}

/**
 * Validate a patch against the design's declared tweaks. Only existing keys may change; the
 * result is the full value set to write.
 */
export function mergeTweakValues(
  parse: Extract<TweakParse, { status: "ok" }>,
  patch: Record<string, unknown>,
): { ok: true; values: TweakValues } | { ok: false; error: string } {
  const keys = Object.keys(patch);
  if (keys.length === 0) return { ok: false, error: "Send at least one value to change." };
  if (keys.length > TWEAK_MAX_KEYS) return { ok: false, error: "Too many values in one patch." };
  const values: TweakValues = { ...parse.values };
  for (const key of keys) {
    const control = parse.controls.find((candidate) => candidate.key === key);
    if (!control)
      return { ok: false, error: `"${key.slice(0, 40)}" is not declared by this design.` };
    const error = tweakValueError(control, patch[key]);
    if (error) return { ok: false, error };
    values[key] = patch[key] as TweakValue;
  }
  return { ok: true, values };
}

/** JSON that is safe inside a <script> element: `<` can never start `</script>` or `<!--`. */
function scriptSafeJson(value: unknown, pretty: boolean): string {
  return JSON.stringify(value, null, pretty ? 2 : undefined)
    .replace(/</gu, "\\u003c")
    .replace(new RegExp(String.fromCharCode(0x2028), "gu"), "\\u2028")
    .replace(new RegExp(String.fromCharCode(0x2029), "gu"), "\\u2029");
}

/**
 * Write new values into the EDITMODE block and leave every other byte of the document alone.
 * Returns null when the document has no block.
 */
export function replaceTweakValues(html: string, values: TweakValues): string | null {
  const block = findBlock(html, "EDITMODE");
  if (!block) return null;
  const inner = html.slice(block.innerStart, block.innerEnd);
  const pretty = inner.includes("\n");
  return `${html.slice(0, block.innerStart)}${scriptSafeJson(values, pretty)}${html.slice(block.innerEnd)}`;
}

/** Values the preview sends to the frame: one flat bounded object. */
export function liveTweakValues(controls: readonly TweakControl[]): TweakValues {
  const values: TweakValues = {};
  for (const control of controls.slice(0, TWEAK_MAX_KEYS)) values[control.key] = control.value;
  return values;
}
