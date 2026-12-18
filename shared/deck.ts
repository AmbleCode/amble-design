/**
 * Deck convention for artifacts of kind `deck`.
 *
 * A deck is one HTML document. Its slides are found, in this order of preference:
 *
 *   1. Outermost elements carrying a slide class: `slide`, `deck-slide`, `ppt-slide` or
 *      `slide-frame` (bundled decks and the Amble starter deck use `<section class="slide">`).
 *   2. Outermost `<section>` elements.
 *   3. Outermost elements with `data-screen-label` (legacy numbered screens).
 *
 * Speaker notes for a slide are read from the first of:
 *
 *   1. a `data-notes` attribute on the slide element;
 *   2. an `<aside class="notes">` (or any element with class `notes`, `speaker-notes`,
 *      `speaker-note` or `slide-notes`) inside the slide;
 *   3. entry N of a JSON array in `<script type="application/json" id="speaker-notes">`
 *      (the bundled templates' format).
 *
 * The scanner is tolerant on purpose: it never throws on malformed markup, skips comments and
 * raw-text elements (script, style, textarea, title) and reports no slides when it finds none.
 * Nothing here runs the document; navigation works by rewriting the slide's own markup so the
 * preview needs no script bridge (see `deckSlideDocument`).
 */

export const DECK_MAX_SLIDES = 200;
export const DECK_MAX_NOTES_CHARS = 8000;
export const DECK_DEFAULT_CANVAS = { width: 1280, height: 720 } as const;

const SLIDE_CLASSES = ["slide", "deck-slide", "ppt-slide", "slide-frame"] as const;
const NOTE_CLASSES = ["notes", "speaker-notes", "speaker-note", "slide-notes"] as const;
const ACTIVE_CLASSES = ["active", "is-active", "current", "present"] as const;
const VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);
const RAW_TEXT_ELEMENTS = new Set(["script", "style", "textarea", "title"]);

export type DeckSlideSource = "class" | "section" | "screen-label";
export type DeckNotesSource = "attribute" | "aside" | "json";

export interface DeckSlide {
  /** Zero-based position. */
  index: number;
  title: string;
  /** Speaker notes, or an empty string. */
  notes: string;
  notesSource: DeckNotesSource | null;
  /** Offsets into the scanned HTML. */
  start: number;
  openEnd: number;
  closeStart: number;
  end: number;
}

export interface DeckInfo {
  slides: DeckSlide[];
  source: DeckSlideSource | null;
  /** Layout size slides are designed for, from `<deck-stage width height>` when present. */
  canvas: { width: number; height: number };
  /** True when more slides existed than DECK_MAX_SLIDES. */
  truncated: boolean;
}

interface ElementNode {
  name: string;
  openStart: number;
  openEnd: number;
  closeStart: number;
  end: number;
  rawAttrs: string;
  attrs: Record<string, string>;
  parent: number;
}

interface ScriptNode {
  attrs: Record<string, string>;
  bodyStart: number;
  bodyEnd: number;
}

interface Scan {
  elements: ElementNode[];
  scripts: ScriptNode[];
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/giu, (match, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1]?.toLowerCase() === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return match;
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    return ENTITIES[body.toLowerCase()] ?? match;
  });
}

export function escapeAttribute(value: string): string {
  return value
    .replace(/&/gu, "&amp;")
    .replace(/"/gu, "&quot;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;");
}

export function escapeText(value: string): string {
  return value.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");
}

function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const pattern = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu;
  let match = pattern.exec(raw);
  while (match) {
    const name = match[1]!.toLowerCase();
    if (!(name in attrs)) attrs[name] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
    match = pattern.exec(raw);
  }
  return attrs;
}

/** Index of the `>` that ends the tag starting at `from`, honouring quoted attribute values. */
function findTagEnd(html: string, from: number): number {
  let quote = "";
  for (let index = from; index < html.length; index += 1) {
    const char = html[index]!;
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ">") {
      return index;
    }
  }
  return -1;
}

function scan(html: string): Scan {
  const elements: ElementNode[] = [];
  const scripts: ScriptNode[] = [];
  const stack: number[] = [];
  const name = /[A-Za-z][A-Za-z0-9:-]*/uy;
  let cursor = 0;
  while (cursor < html.length) {
    const lt = html.indexOf("<", cursor);
    if (lt < 0) break;
    if (html.startsWith("<!--", lt)) {
      const close = html.indexOf("-->", lt + 4);
      cursor = close < 0 ? html.length : close + 3;
      continue;
    }
    const next = html[lt + 1];
    if (next === "!" || next === "?") {
      const close = html.indexOf(">", lt);
      cursor = close < 0 ? html.length : close + 1;
      continue;
    }
    const closing = next === "/";
    name.lastIndex = lt + (closing ? 2 : 1);
    const found = name.exec(html);
    if (!found) {
      cursor = lt + 1;
      continue;
    }
    const tag = found[0].toLowerCase();
    const attrsStart = name.lastIndex;
    const close = findTagEnd(html, attrsStart);
    if (close < 0) break;
    cursor = close + 1;

    if (closing) {
      let position = stack.length - 1;
      while (position >= 0 && elements[stack[position]!]!.name !== tag) position -= 1;
      if (position < 0) continue;
      while (stack.length - 1 > position) {
        const implicit = elements[stack.pop()!]!;
        implicit.closeStart = lt;
        implicit.end = lt;
      }
      const matched = elements[stack.pop()!]!;
      matched.closeStart = lt;
      matched.end = close + 1;
      continue;
    }

    const rawAttrs = html.slice(attrsStart, close).replace(/\/\s*$/u, "");
    const selfClosed = html[close - 1] === "/";
    if (RAW_TEXT_ELEMENTS.has(tag) && !selfClosed) {
      const closer = new RegExp(`</${tag}\\s*>`, "giu");
      closer.lastIndex = close + 1;
      const end = closer.exec(html);
      const bodyEnd = end ? end.index : html.length;
      if (tag === "script") {
        scripts.push({ attrs: parseAttributes(rawAttrs), bodyStart: close + 1, bodyEnd });
      }
      cursor = end ? end.index + end[0].length : html.length;
      continue;
    }
    if (VOID_ELEMENTS.has(tag) || selfClosed) continue;
    elements.push({
      name: tag,
      openStart: lt,
      openEnd: close + 1,
      closeStart: html.length,
      end: html.length,
      rawAttrs,
      attrs: parseAttributes(rawAttrs),
      parent: stack.length > 0 ? stack[stack.length - 1]! : -1,
    });
    stack.push(elements.length - 1);
  }
  return { elements, scripts };
}

function classTokens(element: ElementNode): string[] {
  return (element.attrs.class ?? "").toLowerCase().split(/\s+/u).filter(Boolean);
}

function outermost(elements: readonly ElementNode[], indexes: readonly number[]): number[] {
  const chosen = new Set(indexes);
  return indexes.filter((index) => {
    let parent = elements[index]!.parent;
    while (parent >= 0) {
      if (chosen.has(parent)) return false;
      parent = elements[parent]!.parent;
    }
    return true;
  });
}

function pickSlides(scanned: Scan): { indexes: number[]; source: DeckSlideSource | null } {
  const { elements } = scanned;
  const byClass: number[] = [];
  const bySection: number[] = [];
  const byLabel: number[] = [];
  elements.forEach((element, index) => {
    if (
      classTokens(element).some((token) => (SLIDE_CLASSES as readonly string[]).includes(token))
    ) {
      byClass.push(index);
    }
    if (element.name === "section") bySection.push(index);
    if (element.attrs["data-screen-label"] !== undefined) byLabel.push(index);
  });
  if (byClass.length > 0) return { indexes: outermost(elements, byClass), source: "class" };
  if (bySection.length > 0) return { indexes: outermost(elements, bySection), source: "section" };
  if (byLabel.length > 0) return { indexes: outermost(elements, byLabel), source: "screen-label" };
  return { indexes: [], source: null };
}

/** Plain text of a markup fragment, keeping paragraph and line breaks. */
export function markupToText(fragment: string): string {
  const text = fragment
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/giu, "")
    .replace(/<!--[\s\S]*?-->/gu, "")
    .replace(/<br\s*\/?>/giu, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|blockquote)\s*>/giu, "\n")
    .replace(/<[^>]*>/gu, "");
  return decodeEntities(text)
    .split("\n")
    .map((line) => line.replace(/[ \t\f\v\u00a0]+/gu, " ").trim())
    .join("\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}

function slideTitle(html: string, element: ElementNode, index: number): string {
  const inner = html.slice(element.openEnd, element.closeStart);
  const heading = /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]\s*>/iu.exec(inner);
  const fromHeading = heading ? markupToText(heading[1]!).replace(/\s+/gu, " ") : "";
  const label = (element.attrs["data-screen-label"] ?? "").trim();
  return (fromHeading || label || `Slide ${index + 1}`).slice(0, 120);
}

function jsonNotes(html: string, scanned: Scan): string[] | null {
  for (const script of scanned.scripts) {
    if (script.attrs.id?.toLowerCase() !== "speaker-notes") continue;
    try {
      const value: unknown = JSON.parse(html.slice(script.bodyStart, script.bodyEnd));
      if (Array.isArray(value)) return value.map((item) => (typeof item === "string" ? item : ""));
    } catch {
      return null;
    }
  }
  return null;
}

function noteElementIn(scanned: Scan, slideIndex: number, slide: ElementNode): ElementNode | null {
  for (let index = slideIndex + 1; index < scanned.elements.length; index += 1) {
    const candidate = scanned.elements[index]!;
    if (candidate.openStart >= slide.end) break;
    if (candidate.openStart < slide.openEnd) continue;
    if (
      classTokens(candidate).some((token) => (NOTE_CLASSES as readonly string[]).includes(token))
    ) {
      return candidate;
    }
  }
  return null;
}

function canvasFrom(scanned: Scan): { width: number; height: number } {
  const stage = scanned.elements.find((element) => element.name === "deck-stage");
  const width = Number(stage?.attrs.width);
  const height = Number(stage?.attrs.height);
  if (Number.isFinite(width) && Number.isFinite(height) && width >= 320 && height >= 180) {
    return { width: Math.min(width, 7680), height: Math.min(height, 4320) };
  }
  return { ...DECK_DEFAULT_CANVAS };
}

function build(html: string, scanned: Scan): DeckInfo {
  const picked = pickSlides(scanned);
  const notesJson = jsonNotes(html, scanned);
  const limited = picked.indexes.slice(0, DECK_MAX_SLIDES);
  const slides = limited.map((elementIndex, index): DeckSlide => {
    const element = scanned.elements[elementIndex]!;
    let notes = "";
    let notesSource: DeckNotesSource | null = null;
    const attribute = (element.attrs["data-notes"] ?? "").trim();
    if (attribute) {
      notes = attribute;
      notesSource = "attribute";
    } else {
      const aside = noteElementIn(scanned, elementIndex, element);
      const text = aside ? markupToText(html.slice(aside.openEnd, aside.closeStart)) : "";
      if (text) {
        notes = text;
        notesSource = "aside";
      } else if (notesJson && (notesJson[index] ?? "").trim()) {
        notes = notesJson[index]!.trim();
        notesSource = "json";
      }
    }
    return {
      index,
      title: slideTitle(html, element, index),
      notes: notes.slice(0, DECK_MAX_NOTES_CHARS),
      notesSource,
      start: element.openStart,
      openEnd: element.openEnd,
      closeStart: element.closeStart,
      end: element.end,
    };
  });
  return {
    slides,
    source: picked.source,
    canvas: canvasFrom(scanned),
    truncated: picked.indexes.length > DECK_MAX_SLIDES,
  };
}

/** Find the slides and notes of a deck document. Never throws. */
export function parseDeck(html: string): DeckInfo {
  try {
    return build(html, scan(html));
  } catch {
    return { slides: [], source: null, canvas: { ...DECK_DEFAULT_CANVAS }, truncated: false };
  }
}

// --- Rendering one slide ---------------------------------------------------------------------

function openTagName(tag: string): string {
  const match = /^<([A-Za-z][A-Za-z0-9:-]*)/u.exec(tag);
  return match ? match[1]! : "div";
}

/** Set (or with `null` remove) one attribute on an opening tag string. */
export function setTagAttribute(tag: string, name: string, value: string | null): string {
  const existing = new RegExp(`(\\s${name}\\s*=\\s*)("[^"]*"|'[^']*'|[^\\s>]+)`, "iu").exec(tag);
  if (existing) {
    if (value === null) return tag.replace(existing[0], "");
    return tag.replace(existing[0], `${existing[1]}"${escapeAttribute(value)}"`);
  }
  if (value === null) return tag;
  const head = `<${openTagName(tag)}`;
  return `${head} ${name}="${escapeAttribute(value)}"${tag.slice(head.length)}`;
}

function withActiveClasses(tag: string): string {
  const existing = /\sclass\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/iu.exec(tag);
  const current = (existing?.[2] ?? existing?.[3] ?? existing?.[4] ?? "")
    .split(/\s+/u)
    .filter(Boolean);
  const merged = [...current, ...ACTIVE_CLASSES.filter((token) => !current.includes(token))];
  return setTagAttribute(tag, "class", merged.join(" "));
}

export function slideAttribute(index: number): string {
  return `data-amble-slide="${index}"`;
}

function deckStyle(index: number | null): string {
  const rules = [
    "aside.notes,.speaker-notes,.speaker-note,.slide-notes{display:none!important}",
    ":where(html,body){overflow:hidden}",
    ":where(body){display:grid;align-items:center;justify-items:stretch;min-height:100vh}",
  ];
  if (index !== null) {
    rules.unshift(`[data-amble-slide]:not([data-amble-slide="${index}"]){display:none!important}`);
  }
  return `<style data-amble-deck>${rules.join("")}</style>`;
}

function injectStyle(html: string, style: string): string {
  const head = /<\/head\s*>/iu.exec(html);
  if (head) return `${html.slice(0, head.index)}${style}${html.slice(head.index)}`;
  const body = /<body\b[^>]*>/iu.exec(html);
  if (body) return `${html.slice(0, body.index)}${style}${html.slice(body.index)}`;
  return `${style}${html}`;
}

export type DeckSlideMode = "hide" | "isolate";

/**
 * A copy of the document that shows only slide `index`.
 *
 * `hide` keeps every slide in the markup and hides the others with CSS, so the deck's own script
 * keeps working (the stage and presenter use it). `isolate` drops the other slides' markup and is
 * meant for script-less thumbnails: each thumbnail then carries one slide instead of the whole
 * deck. Both mark the shown slide with the usual active classes, so decks that reveal
 * `.slide.active` still render it, and hide notes elements.
 */
export function deckSlideDocument(
  html: string,
  info: DeckInfo,
  index: number,
  mode: DeckSlideMode = "hide",
): string {
  const slide = info.slides[index];
  if (!slide) return html;
  const tagOf = (target: DeckSlide) => html.slice(target.start, target.openEnd);
  const mark = (target: DeckSlide, active: boolean) => {
    const marked = setTagAttribute(tagOf(target), "data-amble-slide", String(target.index));
    return active ? withActiveClasses(marked) : marked;
  };

  if (mode === "isolate") {
    const first = info.slides[0]!;
    const last = info.slides[info.slides.length - 1]!;
    const shown = `${mark(slide, true)}${html.slice(slide.openEnd, slide.end)}`;
    return injectStyle(
      `${html.slice(0, first.start)}${shown}${html.slice(last.end)}`,
      deckStyle(null),
    );
  }

  let output = "";
  let cursor = 0;
  for (const target of info.slides) {
    output += html.slice(cursor, target.start) + mark(target, target.index === index);
    cursor = target.openEnd;
  }
  output += html.slice(cursor);
  return injectStyle(output, deckStyle(index));
}

// --- Editing notes ---------------------------------------------------------------------------

export class DeckNotesError extends Error {
  constructor(
    readonly code:
      | "LYRE_DESIGN_SLIDE_NOT_FOUND"
      | "LYRE_DESIGN_NOTES_UNSAFE"
      | "LYRE_DESIGN_NOTES_TOO_LONG",
    detail: string,
  ) {
    super(`${code}: ${detail}`);
    this.name = "DeckNotesError";
  }
}

interface TextEdit {
  start: number;
  end: number;
  text: string;
}

function normalizeNotes(notes: string): string {
  return notes.replace(/\r\n?/gu, "\n").trim();
}

function jsonText(notes: readonly string[]): string {
  return `\n${JSON.stringify(notes).replace(/</gu, "\\u003c")}\n`;
}

/**
 * Set the speaker notes of one slide and return the new document. The note is written to the
 * source the reader prefers (attribute, then notes element, then the JSON block), or to a new
 * `data-notes` attribute when the slide has none. Clearing empties every source for the slide.
 * The result is parsed again and must read back exactly what was written, otherwise the edit is
 * refused and the caller keeps the original document.
 */
export function setSlideNotes(html: string, slideIndex: number, notes: string): string {
  const value = normalizeNotes(notes);
  if (value.length > DECK_MAX_NOTES_CHARS) {
    throw new DeckNotesError(
      "LYRE_DESIGN_NOTES_TOO_LONG",
      `Notes are limited to ${DECK_MAX_NOTES_CHARS} characters.`,
    );
  }
  const scanned = scan(html);
  const info = build(html, scanned);
  const slide = info.slides[slideIndex];
  if (!slide) {
    throw new DeckNotesError(
      "LYRE_DESIGN_SLIDE_NOT_FOUND",
      "That slide does not exist in this deck.",
    );
  }
  const picked = pickSlides(scanned).indexes[slideIndex]!;
  const element = scanned.elements[picked]!;
  const aside = noteElementIn(scanned, picked, element);
  const asideHasText = aside
    ? markupToText(html.slice(aside.openEnd, aside.closeStart)) !== ""
    : false;
  const json = jsonNotes(html, scanned);
  const jsonScript = scanned.scripts.find(
    (script) => script.attrs.id?.toLowerCase() === "speaker-notes",
  );
  const hasAttribute = (element.attrs["data-notes"] ?? "").trim() !== "";
  const edits: TextEdit[] = [];

  const writeAttribute = (next: string | null) =>
    edits.push({
      start: slide.start,
      end: slide.openEnd,
      text: setTagAttribute(html.slice(slide.start, slide.openEnd), "data-notes", next),
    });
  const writeAside = (next: string) => {
    if (aside) edits.push({ start: aside.openEnd, end: aside.closeStart, text: escapeText(next) });
  };
  const writeJson = (next: string) => {
    if (!jsonScript || !json) return;
    const entries = [...json];
    while (entries.length <= slideIndex) entries.push("");
    entries[slideIndex] = next;
    edits.push({ start: jsonScript.bodyStart, end: jsonScript.bodyEnd, text: jsonText(entries) });
  };

  if (value === "") {
    if (element.attrs["data-notes"] !== undefined) writeAttribute(null);
    if (aside && asideHasText) writeAside("");
    if (json && (json[slideIndex] ?? "") !== "") writeJson("");
  } else {
    // Write to the source the reader prefers; a slide with none gets a data-notes attribute.
    let target: DeckNotesSource;
    if (hasAttribute) target = "attribute";
    else if (asideHasText) target = "aside";
    else if (json && (json[slideIndex] ?? "").trim()) target = "json";
    else if (aside) target = "aside";
    else if (jsonScript && json) target = "json";
    else target = "attribute";
    if (target === "attribute") writeAttribute(value);
    else if (target === "aside") writeAside(value);
    else writeJson(value);
  }

  const ordered = [...edits].sort((left, right) => left.start - right.start);
  for (let index = 1; index < ordered.length; index += 1) {
    if (ordered[index]!.start < ordered[index - 1]!.end) {
      throw new DeckNotesError(
        "LYRE_DESIGN_NOTES_UNSAFE",
        "The notes could not be placed safely in this deck.",
      );
    }
  }
  let output = html;
  for (const edit of [...ordered].toReversed()) {
    output = output.slice(0, edit.start) + edit.text + output.slice(edit.end);
  }

  const verified = parseDeck(output);
  const same =
    verified.slides.length === info.slides.length &&
    verified.slides.every((candidate, position) => {
      const expected = position === slideIndex ? value : info.slides[position]!.notes;
      return candidate.notes === expected;
    });
  if (!same) {
    throw new DeckNotesError(
      "LYRE_DESIGN_NOTES_UNSAFE",
      "The notes could not be placed safely in this deck.",
    );
  }
  return output;
}
