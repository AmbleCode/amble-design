import { COMMENT_MAX_COORDINATE, COMMENT_MAX_SELECTOR } from "../../shared/comments";
import { DIRECT_EDIT_MAX_TEXT, EDITABLE_ATTRIBUTES } from "../../shared/direct-edit";

/**
 * What the preview frame reports when an element is picked in Edit mode: enough to fill the edit
 * form. Everything is untrusted (the design's own script runs in the same frame) and bounded here.
 */
export interface EditTarget {
  /** CSS path, the same format comments use. */
  selector: string;
  tag: string;
  /** The element's text when it holds only text, else null (its text is not editable in place). */
  text: string | null;
  /** Computed values for the properties the form edits, as the browser reports them. */
  styles: Record<string, string>;
  /** Current values of the attributes the form edits (only those present). */
  attrs: Record<string, string>;
  rect: { left: number; top: number; width: number; height: number };
}

export const EDIT_STYLE_KEYS: readonly string[] = [
  "color",
  "background-color",
  "font-size",
  "font-weight",
  "font-style",
  "text-align",
  "line-height",
  "letter-spacing",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "border-top-left-radius",
  "opacity",
];

const TAG = /^[a-z][a-z0-9-]{0,39}$/u;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finite(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    Math.abs(value) <= COMMENT_MAX_COORDINATE
    ? value
    : null;
}

function stringMap(
  value: unknown,
  allowed: readonly string[],
  maxLength: number,
): Record<string, string> | null {
  if (!isRecord(value)) return null;
  const out: Record<string, string> = {};
  for (const key of allowed) {
    const item = value[key];
    if (item === undefined) continue;
    if (typeof item !== "string" || item.length > maxLength) return null;
    out[key] = item;
  }
  return out;
}

/** Validate an `edit-select` message body, or return null. */
export function parseEditTarget(message: Record<string, unknown>): EditTarget | null {
  const { selector, tag, text, styles, attrs, rect } = message;
  if (typeof selector !== "string" || !selector || selector.length > COMMENT_MAX_SELECTOR)
    return null;
  if (typeof tag !== "string" || !TAG.test(tag)) return null;
  if (text !== null && (typeof text !== "string" || text.length > DIRECT_EDIT_MAX_TEXT))
    return null;
  const parsedStyles = stringMap(styles, EDIT_STYLE_KEYS, 120);
  const parsedAttrs = stringMap(attrs, EDITABLE_ATTRIBUTES, 500);
  if (!parsedStyles || !parsedAttrs || !isRecord(rect)) return null;
  const left = finite(rect.left);
  const top = finite(rect.top);
  const width = finite(rect.width);
  const height = finite(rect.height);
  if (
    left === null ||
    top === null ||
    width === null ||
    height === null ||
    width < 0 ||
    height < 0
  ) {
    return null;
  }
  return {
    selector,
    tag,
    text: text as string | null,
    styles: parsedStyles,
    attrs: parsedAttrs,
    rect: { left, top, width, height },
  };
}
