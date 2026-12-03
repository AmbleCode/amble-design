import { z } from "zod";
import {
  RAW_TEXT_TAGS,
  VOID_TAGS,
  allElements,
  attribute,
  scanHtml,
  type HtmlElement,
} from "./html-tree";

/**
 * Direct edits for an HTML artifact: change one element's text, inline style or a few attributes,
 * or remove it, by splicing exact ranges of the stored source. Nothing else in the document is
 * touched, so an edit made in the panel and one made by an agent produce the same small diff and
 * go through the same revision path (see server/direct-edit-service.ts).
 *
 * Elements are addressed by the CSS path the preview runtime reports for a pick (the same string
 * comments use): `#id`, or `body > div:nth-of-type(2) > h1`. The path is resolved against the
 * *stored source*, not the live DOM, so an element that a script created, or one the browser
 * moved, cannot be found. That is a refusal, never a guess: every op also carries the element's
 * tag, text edits carry the text they expect to replace, and any mismatch fails the whole batch.
 *
 * A person selects an element, edits text and a short list of style fields, or removes it. The
 * scanner, resolver and validators here are written for this add-on.
 */

export const DIRECT_EDIT_ERROR = "LYRE_DESIGN_EDIT_INVALID";
export const DIRECT_EDIT_NOT_FOUND = "LYRE_DESIGN_EDIT_NOT_FOUND";
export const DIRECT_EDIT_STALE = "LYRE_DESIGN_EDIT_STALE";

export const DIRECT_EDIT_MAX_OPS = 20;
export const DIRECT_EDIT_MAX_TEXT = 5000;
export const DIRECT_EDIT_MAX_SELECTOR = 2000;
export const DIRECT_EDIT_MAX_VALUE = 200;

export class DirectEditError extends Error {
  readonly code: string;
  readonly index: number;
  constructor(code: string, index: number, message: string) {
    super(`${code}: ${message}${index >= 0 ? ` (edit ${index + 1})` : ""}`);
    this.name = "DirectEditError";
    this.code = code;
    this.index = index;
  }
}

// --- Style properties ----------------------------------------------------------------------------

type StyleKind =
  | "color"
  | "length"
  | "lengths4"
  | "margins4"
  | "lineHeight"
  | "opacity"
  | "keyword";

interface StyleRule {
  kind: StyleKind;
  keywords?: readonly string[];
  /** Longhands removed from the inline style when this shorthand is set. */
  longhands?: readonly string[];
}

const sides = (prefix: string, suffix = ""): string[] =>
  ["top", "right", "bottom", "left"].map((side) => `${prefix}-${side}${suffix}`);

/** The properties the panel and agents may set. Anything else is refused. */
export const EDITABLE_STYLES: Readonly<Record<string, StyleRule>> = {
  color: { kind: "color" },
  "background-color": { kind: "color" },
  "border-color": { kind: "color" },
  "font-size": { kind: "length" },
  "line-height": { kind: "lineHeight" },
  "letter-spacing": { kind: "length" },
  "font-weight": {
    kind: "keyword",
    keywords: ["normal", "bold", "100", "200", "300", "400", "500", "600", "700", "800", "900"],
  },
  "font-style": { kind: "keyword", keywords: ["normal", "italic"] },
  "text-align": {
    kind: "keyword",
    keywords: ["left", "right", "center", "justify", "start", "end"],
  },
  "text-decoration": { kind: "keyword", keywords: ["none", "underline", "line-through"] },
  "text-transform": { kind: "keyword", keywords: ["none", "uppercase", "lowercase", "capitalize"] },
  padding: { kind: "lengths4", longhands: sides("padding") },
  ...Object.fromEntries(sides("padding").map((name) => [name, { kind: "length" } as StyleRule])),
  margin: { kind: "margins4", longhands: sides("margin") },
  ...Object.fromEntries(sides("margin").map((name) => [name, { kind: "margins4" } as StyleRule])),
  "border-radius": { kind: "lengths4" },
  gap: { kind: "length" },
  width: { kind: "length" },
  "max-width": { kind: "length" },
  "min-height": { kind: "length" },
  opacity: { kind: "opacity" },
};

const HEX = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/u;
const FUNCTIONAL =
  /^(?:rgb|rgba|hsl|hsla)\(\s*[0-9.]+(?:deg)?[\s,]+[0-9.]+%?[\s,]+[0-9.]+%?(?:\s*[,/]\s*[0-9.]+%?)?\s*\)$/u;
const VAR = /^var\(--[A-Za-z0-9_-]{1,64}(?:,\s*[A-Za-z0-9#%.() ,-]{1,40})?\)$/u;
const NAMED_COLOR = /^[a-zA-Z]{3,24}$/u;
const LENGTH = /^-?(?:\d{1,5}(?:\.\d{1,3})?|\.\d{1,3})(?:px|rem|em|%|vw|vh|ch)?$/u;

export function isColorValue(value: string): boolean {
  return HEX.test(value) || FUNCTIONAL.test(value) || VAR.test(value) || NAMED_COLOR.test(value);
}

function isLength(value: string): boolean {
  return value === "0" || LENGTH.test(value) || VAR.test(value);
}

/** A reason a value is not allowed for a property, or null when it is. */
export function styleValueProblem(property: string, raw: string): string | null {
  const rule = EDITABLE_STYLES[property];
  if (!rule) return `The style property "${property}" cannot be edited.`;
  const value = raw.trim();
  if (!value || value.length > DIRECT_EDIT_MAX_VALUE) return `Give "${property}" a short value.`;
  if (/[;{}<>"'\\@]|\/\*|\*\/|url\s*\(|expression\s*\(|javascript:|!important/iu.test(value)) {
    return `The value for "${property}" contains characters that are not allowed.`;
  }
  switch (rule.kind) {
    case "color":
      return isColorValue(value) ? null : `"${value}" is not a colour.`;
    case "length":
      return isLength(value) ? null : `"${value}" is not a length such as 16px or 1.5rem.`;
    case "lengths4": {
      const parts = value.split(/\s+/u);
      return parts.length >= 1 && parts.length <= 4 && parts.every(isLength)
        ? null
        : `"${value}" must be one to four lengths such as 8px 16px.`;
    }
    case "margins4": {
      const parts = value.split(/\s+/u);
      return parts.length >= 1 &&
        parts.length <= 4 &&
        parts.every((part) => part === "auto" || isLength(part))
        ? null
        : `"${value}" must be one to four lengths (or auto).`;
    }
    case "lineHeight":
      return value === "normal" || isLength(value) ? null : `"${value}" is not a line height.`;
    case "opacity": {
      const number = Number(value);
      return /^[0-9.]+$/u.test(value) && number >= 0 && number <= 1
        ? null
        : "Opacity must be a number from 0 to 1.";
    }
    case "keyword":
      return rule.keywords!.includes(value.toLowerCase())
        ? null
        : `"${value}" is not one of ${rule.keywords!.join(", ")}.`;
  }
}

/** Split an inline `style` attribute into declarations, respecting parentheses and quotes. */
export function parseInlineStyle(text: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  let depth = 0;
  let quote = "";
  let current = "";
  const flush = (): void => {
    const colon = current.indexOf(":");
    if (colon > 0) {
      const name = current.slice(0, colon).trim().toLowerCase();
      const value = current.slice(colon + 1).trim();
      if (name && value) out.push([name, value]);
    }
    current = "";
  };
  for (const char of text) {
    if (quote) {
      if (char === quote) quote = "";
      current += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      current += char;
    } else if (char === "(") {
      depth += 1;
      current += char;
    } else if (char === ")") {
      depth = Math.max(0, depth - 1);
      current += char;
    } else if (char === ";" && depth === 0) {
      flush();
    } else {
      current += char;
    }
  }
  flush();
  return out;
}

/** Apply `set` and `remove` to an inline style, keeping the author's other declarations. */
export function mergeInlineStyle(
  existing: string,
  set: Readonly<Record<string, string>>,
  remove: readonly string[] = [],
): string {
  let declarations = parseInlineStyle(existing);
  const dropping = new Set<string>(remove.map((name) => name.toLowerCase()));
  for (const name of Object.keys(set)) {
    dropping.add(name);
    // A shorthand overrides its longhands when it comes later, so older longhands must go.
    for (const longhand of EDITABLE_STYLES[name]?.longhands ?? []) dropping.add(longhand);
  }
  declarations = declarations.filter(([name]) => !dropping.has(name));
  for (const [name, value] of Object.entries(set)) declarations.push([name, value.trim()]);
  return declarations.map(([name, value]) => `${name}: ${value}`).join("; ");
}

// --- Attributes ----------------------------------------------------------------------------------

export const EDITABLE_ATTRIBUTES: readonly string[] = [
  "alt",
  "title",
  "aria-label",
  "href",
  "placeholder",
];
const MAX_ATTRIBUTE = 500;

export function attributeValueProblem(name: string, value: string): string | null {
  if (!EDITABLE_ATTRIBUTES.includes(name)) return `The attribute "${name}" cannot be edited.`;
  if (value.length > MAX_ATTRIBUTE) return `The ${name} text is too long.`;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/u.test(value)) return `The ${name} text contains control characters.`;
  if (name === "href") {
    const scheme = /^\s*([a-zA-Z][a-zA-Z0-9+.-]*):/u.exec(value)?.[1]?.toLowerCase();
    if (scheme && !["http", "https", "mailto", "tel"].includes(scheme)) {
      return "Links may use http, https, mailto or tel, or be relative.";
    }
  }
  return null;
}

// --- Operations ----------------------------------------------------------------------------------

const selector = z.string().min(1).max(DIRECT_EDIT_MAX_SELECTOR);
const tag = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/u);

export const directEditSchema = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("text"),
    selector,
    tag,
    /** The text the element is expected to hold now (as the preview showed it). Guards against stale picks. */
    from: z.string().max(DIRECT_EDIT_MAX_TEXT).optional(),
    text: z.string().max(DIRECT_EDIT_MAX_TEXT),
  }),
  z.strictObject({
    op: z.literal("style"),
    selector,
    tag,
    set: z.record(z.string().max(40), z.string().max(DIRECT_EDIT_MAX_VALUE)).optional(),
    remove: z.array(z.string().max(40)).max(20).optional(),
  }),
  z.strictObject({
    op: z.literal("attribute"),
    selector,
    tag,
    name: z.string().max(40),
    /** null removes the attribute. */
    value: z.string().max(MAX_ATTRIBUTE).nullable(),
  }),
  z.strictObject({ op: z.literal("remove"), selector, tag }),
]);

export type DirectEdit = z.infer<typeof directEditSchema>;

export interface DirectEditResult {
  html: string;
  /** Number of edits applied (always the batch size: a failure applies none). */
  applied: number;
}

// --- Selector resolution -------------------------------------------------------------------------

interface Segment {
  id?: string;
  tag?: string;
  nth?: number;
}

function unescapeIdent(text: string): string {
  return text.replace(
    /\\([0-9a-fA-F]{1,6})\s?|\\(.)/gu,
    (_match, hex: string | undefined, char: string | undefined) => {
      if (hex) {
        const code = Number.parseInt(hex, 16);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
      }
      return char ?? "";
    },
  );
}

/** Split on ` > ` that is not inside an escape. The runtime escapes `>` and spaces in ids. */
function splitPath(path: string): string[] {
  const parts: string[] = [];
  let current = "";
  for (let index = 0; index < path.length; index += 1) {
    const char = path[index]!;
    if (char === "\\") {
      current += char + (path[index + 1] ?? "");
      index += 1;
    } else if (char === " " && path.startsWith(" > ", index)) {
      parts.push(current);
      current = "";
      index += 2;
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts;
}

function parseSegment(text: string): Segment | null {
  if (text.startsWith("#")) {
    const id = unescapeIdent(text.slice(1));
    return id ? { id } : null;
  }
  // `tag#id` is the form people write by hand; the panel itself emits `#id` or `tag:nth-of-type(n)`.
  const tagged = /^([a-z][a-z0-9-]*)#(.+)$/u.exec(text);
  if (tagged) {
    const id = unescapeIdent(tagged[2]!);
    return id ? { tag: tagged[1]!, id } : null;
  }
  const match = /^([a-z][a-z0-9-]*)(?::nth-of-type\((\d{1,5})\))?$/u.exec(text);
  if (!match) return null;
  return { tag: match[1]!, ...(match[2] ? { nth: Number(match[2]) } : {}) };
}

/** The elements that play the roles of body and head for a document with or without those tags. */
function documentParts(root: HtmlElement): { body: HtmlElement | null; head: HtmlElement | null } {
  const html = root.children.find((child) => child.tag === "html");
  const top = html ? html.children : root.children;
  const head = top.find((child) => child.tag === "head") ?? null;
  const explicitBody = top.find((child) => child.tag === "body") ?? null;
  if (explicitBody) return { body: explicitBody, head };
  // Without a body tag, the preview wraps everything in one; mirror that with a virtual body.
  const children = html ? top.filter((child) => child.tag !== "head") : root.children;
  const body: HtmlElement = {
    tag: "body",
    attrs: [],
    start: -1,
    startTagEnd: -1,
    closeStart: -1,
    end: -1,
    parent: root,
    children,
  };
  return { body, head };
}

/** Find the element a CSS path from the preview runtime points at, or null. */
export function resolveSelector(root: HtmlElement, path: string): HtmlElement | null {
  const segments: Segment[] = [];
  for (const part of splitPath(path.trim())) {
    const segment = parseSegment(part.trim());
    if (!segment) return null;
    segments.push(segment);
  }
  if (segments.length === 0) return null;
  let node: HtmlElement;
  let index = 0;
  const first = segments[0]!;
  if (first.id !== undefined) {
    const matches = allElements(root).filter(
      (element) =>
        attribute(element, "id")?.value === first.id && (!first.tag || element.tag === first.tag),
    );
    if (matches.length !== 1) return null;
    node = matches[0]!;
    index = 1;
  } else {
    const { body, head } = documentParts(root);
    const start = first.tag === "head" ? head : first.tag === "body" ? body : null;
    if (!start) return null;
    node = start;
    index = 1;
  }
  for (; index < segments.length; index += 1) {
    const segment = segments[index]!;
    if (segment.id !== undefined) {
      const byId = node.children.filter(
        (child) => child.tag === segment.tag && attribute(child, "id")?.value === segment.id,
      );
      if (byId.length !== 1) return null;
      node = byId[0]!;
      continue;
    }
    const same: HtmlElement[] = node.children.filter((child) => child.tag === segment.tag);
    if (segment.nth === undefined) {
      if (same.length !== 1) return null;
      node = same[0]!;
    } else {
      const chosen = same[segment.nth - 1];
      if (!chosen) return null;
      node = chosen;
    }
  }
  return node;
}

// --- Text ----------------------------------------------------------------------------------------

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** Decode entities; returns null when one is unknown so the caller can skip a strict comparison. */
function decodeEntities(text: string): string | null {
  let unknown = false;
  const out = text.replace(
    /&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/gu,
    (_match, body: string) => {
      if (body.startsWith("#x")) return String.fromCodePoint(Number.parseInt(body.slice(2), 16));
      if (body.startsWith("#")) return String.fromCodePoint(Number.parseInt(body.slice(1), 10));
      const known = ENTITIES[body];
      if (known === undefined) {
        unknown = true;
        return "";
      }
      return known;
    },
  );
  return unknown ? null : out;
}

const squash = (text: string): string => text.replace(/\s+/gu, " ").trim();

export function escapeText(text: string): string {
  return text.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");
}

function escapeAttribute(text: string): string {
  return text.replace(/&/gu, "&amp;").replace(/"/gu, "&quot;");
}

/** Existing declarations arrive as written (already entity-encoded), so only quotes need care. */
function escapeStyleAttribute(text: string): string {
  return text.replace(/"/gu, "&quot;");
}

// --- Applying ------------------------------------------------------------------------------------

function fail(code: string, index: number, message: string): never {
  throw new DirectEditError(code, index, message);
}

function locate(source: string, edit: DirectEdit, index: number): HtmlElement {
  const root = scanHtml(source);
  const element = resolveSelector(root, edit.selector);
  if (!element || element.start < 0) {
    fail(
      DIRECT_EDIT_NOT_FOUND,
      index,
      `No element in the stored source matches "${edit.selector}". It may be created by a script; edit the document with update_design_artifact instead.`,
    );
  }
  if (element.tag !== edit.tag) {
    fail(
      DIRECT_EDIT_STALE,
      index,
      `"${edit.selector}" is a <${element.tag}> in the stored source, not a <${edit.tag}>. Pick the element again.`,
    );
  }
  return element;
}

function splice(source: string, start: number, end: number, replacement: string): string {
  return source.slice(0, start) + replacement + source.slice(end);
}

function applyText(
  source: string,
  edit: Extract<DirectEdit, { op: "text" }>,
  index: number,
): string {
  const element = locate(source, edit, index);
  // An element closed implicitly (an <li> before the next <li>) has no end tag: its text runs to
  // where the next element began.
  const innerEnd = element.closeStart >= 0 ? element.closeStart : element.end;
  if (
    VOID_TAGS.has(element.tag) ||
    RAW_TEXT_TAGS.has(element.tag) ||
    (element.closeStart < 0 && element.end <= element.startTagEnd)
  ) {
    fail(DIRECT_EDIT_ERROR, index, `The text of <${element.tag}> cannot be edited this way.`);
  }
  if (element.children.length > 0) {
    fail(
      DIRECT_EDIT_ERROR,
      index,
      `<${element.tag}> contains other elements. Pick the inner element whose text you want to change.`,
    );
  }
  const current = source.slice(element.startTagEnd, innerEnd);
  if (current.includes("<")) {
    fail(
      DIRECT_EDIT_ERROR,
      index,
      `<${element.tag}> contains a comment or markup, so its text is not plain.`,
    );
  }
  if (edit.from !== undefined) {
    const decoded = decodeEntities(current);
    if (decoded !== null && squash(decoded) !== squash(edit.from)) {
      fail(
        DIRECT_EDIT_STALE,
        index,
        `The element's text is now "${squash(decoded).slice(0, 80)}", not what you picked. Pick it again.`,
      );
    }
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(edit.text)) {
    fail(DIRECT_EDIT_ERROR, index, "The text contains control characters.");
  }
  return splice(source, element.startTagEnd, innerEnd, escapeText(edit.text));
}

function applyStyle(
  source: string,
  edit: Extract<DirectEdit, { op: "style" }>,
  index: number,
): string {
  const set = edit.set ?? {};
  const remove = edit.remove ?? [];
  if (Object.keys(set).length === 0 && remove.length === 0) {
    fail(DIRECT_EDIT_ERROR, index, "A style edit needs at least one property to set or remove.");
  }
  const normalised: Record<string, string> = {};
  for (const [rawName, value] of Object.entries(set)) {
    const name = rawName.toLowerCase();
    const problem = styleValueProblem(name, value);
    if (problem) fail(DIRECT_EDIT_ERROR, index, problem);
    normalised[name] = value.trim();
  }
  for (const name of remove) {
    if (!EDITABLE_STYLES[name.toLowerCase()]) {
      fail(DIRECT_EDIT_ERROR, index, `The style property "${name}" cannot be edited.`);
    }
  }
  const element = locate(source, edit, index);
  if (element.tag === "html" || element.tag === "head") {
    fail(DIRECT_EDIT_ERROR, index, `<${element.tag}> cannot be styled.`);
  }
  const existing = attribute(element, "style");
  const merged = mergeInlineStyle(existing?.value ?? "", normalised, remove);
  if (existing) {
    if (!merged) {
      // Drop the now-empty attribute with its leading space.
      let start = existing.start;
      while (start > element.start && /\s/u.test(source[start - 1]!)) start -= 1;
      return splice(source, start, existing.end, "");
    }
    return splice(source, existing.start, existing.end, `style="${escapeStyleAttribute(merged)}"`);
  }
  if (!merged) return source;
  const tagText = source.slice(element.start, element.startTagEnd);
  const closing = tagText.endsWith("/>") ? element.startTagEnd - 2 : element.startTagEnd - 1;
  const before = source[closing - 1] ?? "";
  const insertAt = /\s/u.test(before) && tagText.endsWith("/>") ? closing - 1 : closing;
  return splice(source, insertAt, insertAt, ` style="${escapeStyleAttribute(merged)}"`);
}

function applyAttribute(
  source: string,
  edit: Extract<DirectEdit, { op: "attribute" }>,
  index: number,
): string {
  const name = edit.name.toLowerCase();
  if (!EDITABLE_ATTRIBUTES.includes(name)) {
    fail(DIRECT_EDIT_ERROR, index, `The attribute "${edit.name}" cannot be edited.`);
  }
  if (edit.value !== null) {
    const problem = attributeValueProblem(name, edit.value);
    if (problem) fail(DIRECT_EDIT_ERROR, index, problem);
  }
  const element = locate(source, edit, index);
  const existing = attribute(element, name);
  if (edit.value === null) {
    if (!existing) return source;
    let start = existing.start;
    while (start > element.start && /\s/u.test(source[start - 1]!)) start -= 1;
    return splice(source, start, existing.end, "");
  }
  const written = `${name}="${escapeAttribute(edit.value)}"`;
  if (existing) return splice(source, existing.start, existing.end, written);
  const tagText = source.slice(element.start, element.startTagEnd);
  const closing = tagText.endsWith("/>") ? element.startTagEnd - 2 : element.startTagEnd - 1;
  const before = source[closing - 1] ?? "";
  const insertAt = /\s/u.test(before) && tagText.endsWith("/>") ? closing - 1 : closing;
  return splice(source, insertAt, insertAt, ` ${written}`);
}

function applyRemove(
  source: string,
  edit: Extract<DirectEdit, { op: "remove" }>,
  index: number,
): string {
  const element = locate(source, edit, index);
  if (element.tag === "html" || element.tag === "head" || element.tag === "body") {
    fail(DIRECT_EDIT_ERROR, index, `<${element.tag}> cannot be removed.`);
  }
  return splice(source, element.start, element.end, "");
}

/**
 * Apply a batch to `html`. All or nothing: the first problem throws a DirectEditError naming the
 * edit, and the caller keeps the original. Edits apply in order, each against the result of the
 * one before, so a later edit's selector must still hold after an earlier remove.
 */
export function applyDirectEdits(html: string, edits: readonly DirectEdit[]): DirectEditResult {
  if (edits.length === 0) fail(DIRECT_EDIT_ERROR, -1, "No edits were given.");
  if (edits.length > DIRECT_EDIT_MAX_OPS) {
    fail(DIRECT_EDIT_ERROR, -1, `At most ${DIRECT_EDIT_MAX_OPS} edits per call.`);
  }
  let source = html;
  edits.forEach((raw, index) => {
    const parsed = directEditSchema.safeParse(raw);
    if (!parsed.success) {
      fail(DIRECT_EDIT_ERROR, index, parsed.error.issues[0]?.message ?? "The edit is not valid.");
    }
    const edit = parsed.data;
    switch (edit.op) {
      case "text":
        source = applyText(source, edit, index);
        break;
      case "style":
        source = applyStyle(source, edit, index);
        break;
      case "attribute":
        source = applyAttribute(source, edit, index);
        break;
      case "remove":
        source = applyRemove(source, edit, index);
        break;
    }
  });
  return { html: source, applied: edits.length };
}
