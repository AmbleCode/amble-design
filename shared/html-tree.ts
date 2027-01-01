/**
 * A small, forgiving HTML scanner that records where every element starts and ends in the
 * source string. It exists so a design can be edited by splicing exact byte ranges (one text node,
 * one attribute, one element) instead of parsing and re-serialising the whole document, which
 * would rewrite everything the author wrote.
 *
 * It is not a spec parser. It handles what agent-written single-file HTML contains: comments,
 * doctype, void elements, raw text elements (script, style, textarea, title), quoted and bare
 * attributes, and the common implicit end tags (`li`, `p`, `dt`, `dd`, `tr`, `td`, `th`,
 * `option`). It does not synthesise `tbody` or move misplaced elements the way a browser does, so
 * a caller must verify what it locates (see direct-edit.ts) before trusting a position.
 */

export interface HtmlAttribute {
  /** Lower-cased attribute name. */
  name: string;
  /** Decoded as written (no entity decoding), or null for a bare attribute. */
  value: string | null;
  /** Range of the whole attribute (name through closing quote) in the source. */
  start: number;
  end: number;
  /** Range of the value text between the quotes (or the bare value); equals start..start when none. */
  valueStart: number;
  valueEnd: number;
}

export interface HtmlElement {
  tag: string;
  attrs: HtmlAttribute[];
  /** Offset of `<`. */
  start: number;
  /** Offset just after the `>` of the start tag. */
  startTagEnd: number;
  /** Offset of the closing tag's `<`, or -1 when the element has none (void, self-closed, implicit). */
  closeStart: number;
  /** Offset just after the element, including its closing tag. */
  end: number;
  parent: HtmlElement | null;
  children: HtmlElement[];
  /** True for the synthetic root, which holds the top-level nodes. */
  root?: boolean;
}

export const VOID_TAGS: ReadonlySet<string> = new Set([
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

/** Elements whose content is text, not markup: nothing inside is an element. */
export const RAW_TEXT_TAGS: ReadonlySet<string> = new Set(["script", "style", "textarea", "title"]);

const BLOCK_CLOSES_P: ReadonlySet<string> = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "div",
  "dl",
  "fieldset",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "table",
  "ul",
]);

/** Start tags that implicitly close an open element of the listed tags (nearest ancestor chain). */
const IMPLICIT_CLOSE: Readonly<Record<string, readonly string[]>> = {
  li: ["li"],
  dt: ["dt", "dd"],
  dd: ["dt", "dd"],
  tr: ["tr", "td", "th"],
  td: ["td", "th"],
  th: ["td", "th"],
  option: ["option"],
  thead: ["tbody", "tfoot", "tr", "td", "th"],
  tbody: ["thead", "tfoot", "tr", "td", "th"],
  tfoot: ["thead", "tbody", "tr", "td", "th"],
};

/** Hard limits so a hostile document cannot make the scanner quadratic or deep. */
export const HTML_TREE_MAX_ELEMENTS = 20_000;
export const HTML_TREE_MAX_DEPTH = 256;

const NAME_START = /[A-Za-z]/u;

function isSpace(code: string): boolean {
  return code === " " || code === "\t" || code === "\n" || code === "\r" || code === "\f";
}

/** Parse the start tag at `from` (which is `<` followed by a letter). Returns null if unterminated. */
function parseStartTag(
  source: string,
  from: number,
): { tag: string; attrs: HtmlAttribute[]; end: number; selfClosing: boolean } | null {
  let index = from + 1;
  const nameStart = index;
  while (
    index < source.length &&
    !isSpace(source[index]!) &&
    source[index] !== ">" &&
    source[index] !== "/"
  ) {
    index += 1;
  }
  const tag = source.slice(nameStart, index).toLowerCase();
  const attrs: HtmlAttribute[] = [];
  let selfClosing = false;
  for (;;) {
    while (index < source.length && isSpace(source[index]!)) index += 1;
    if (index >= source.length) return null;
    const char = source[index]!;
    if (char === ">") return { tag, attrs, end: index + 1, selfClosing };
    if (char === "/") {
      if (source[index + 1] === ">") {
        selfClosing = true;
        return { tag, attrs, end: index + 2, selfClosing };
      }
      index += 1;
      continue;
    }
    const attrStart = index;
    while (
      index < source.length &&
      !isSpace(source[index]!) &&
      source[index] !== "=" &&
      source[index] !== ">" &&
      !(source[index] === "/" && source[index + 1] === ">")
    ) {
      index += 1;
    }
    const name = source.slice(attrStart, index).toLowerCase();
    let cursor = index;
    while (cursor < source.length && isSpace(source[cursor]!)) cursor += 1;
    if (source[cursor] !== "=") {
      attrs.push({
        name,
        value: null,
        start: attrStart,
        end: index,
        valueStart: index,
        valueEnd: index,
      });
      continue;
    }
    cursor += 1;
    while (cursor < source.length && isSpace(source[cursor]!)) cursor += 1;
    const quote = source[cursor];
    if (quote === '"' || quote === "'") {
      const close = source.indexOf(quote, cursor + 1);
      if (close < 0) return null;
      attrs.push({
        name,
        value: source.slice(cursor + 1, close),
        start: attrStart,
        end: close + 1,
        valueStart: cursor + 1,
        valueEnd: close,
      });
      index = close + 1;
    } else {
      const valueStart = cursor;
      while (cursor < source.length && !isSpace(source[cursor]!) && source[cursor] !== ">")
        cursor += 1;
      attrs.push({
        name,
        value: source.slice(valueStart, cursor),
        start: attrStart,
        end: cursor,
        valueStart,
        valueEnd: cursor,
      });
      index = cursor;
    }
  }
}

/** Index just past the end of the raw text element body starting at `from`, plus where `</tag` begins. */
function findRawTextEnd(
  source: string,
  from: number,
  tag: string,
): { closeStart: number; end: number } | null {
  const lower = source.toLowerCase();
  const needle = `</${tag}`;
  let search = from;
  for (;;) {
    const close = lower.indexOf(needle, search);
    if (close < 0) return null;
    const after = source[close + needle.length];
    if (after === undefined || after === ">" || isSpace(after) || after === "/") {
      const gt = source.indexOf(">", close);
      return { closeStart: close, end: gt < 0 ? source.length : gt + 1 };
    }
    search = close + needle.length;
  }
}

/** Scan `source` into a tree under a synthetic root. Never throws; malformed input degrades. */
export function scanHtml(source: string): HtmlElement {
  const root: HtmlElement = {
    tag: "#root",
    attrs: [],
    start: 0,
    startTagEnd: 0,
    closeStart: source.length,
    end: source.length,
    parent: null,
    children: [],
    root: true,
  };
  const stack: HtmlElement[] = [root];
  let count = 0;
  let index = 0;
  const closeTop = (at: number, closeStart: number): void => {
    const top = stack.pop()!;
    top.closeStart = closeStart;
    top.end = at;
  };
  while (index < source.length) {
    const lt = source.indexOf("<", index);
    if (lt < 0) break;
    const next = source[lt + 1];
    if (next === "!" || next === "?") {
      if (source.startsWith("<!--", lt)) {
        const close = source.indexOf("-->", lt + 4);
        index = close < 0 ? source.length : close + 3;
      } else {
        const close = source.indexOf(">", lt + 2);
        index = close < 0 ? source.length : close + 1;
      }
      continue;
    }
    if (next === "/") {
      const gt = source.indexOf(">", lt + 2);
      const stop = gt < 0 ? source.length : gt + 1;
      const name = source
        .slice(lt + 2, gt < 0 ? source.length : gt)
        .trim()
        .toLowerCase();
      const closeMatching = () => {
        for (let depth = stack.length - 1; depth > 0; depth -= 1) {
          if (stack[depth]!.tag !== name) continue;
          while (stack.length - 1 > depth) closeTop(lt, -1);
          closeTop(stop, lt);
          return;
        }
      };
      closeMatching();
      index = stop;
      continue;
    }
    if (next === undefined || !NAME_START.test(next)) {
      index = lt + 1;
      continue;
    }
    const parsed = parseStartTag(source, lt);
    if (!parsed) break;
    const { tag } = parsed;
    // Implicit end tags before this start tag.
    if (BLOCK_CLOSES_P.has(tag) && stack.at(-1)?.tag === "p") closeTop(lt, -1);
    const closeImplicit = () => {
      const closes = IMPLICIT_CLOSE[tag];
      if (!closes) return;
      // Close down to the outermost match inside the nearest table or list: a new `<tr>` must end
      // the open `<td>` and the `<tr>` around it, not only the `<td>`.
      let target = -1;
      for (let depth = stack.length - 1; depth > 0; depth -= 1) {
        const candidate = stack[depth]!.tag;
        if (closes.includes(candidate)) target = depth;
        else if (
          candidate === "table" ||
          candidate === "ul" ||
          candidate === "ol" ||
          candidate === "dl"
        )
          break;
      }
      if (target > 0) while (stack.length - 1 >= target) closeTop(lt, -1);
    };
    closeImplicit();
    count += 1;
    if (count > HTML_TREE_MAX_ELEMENTS || stack.length > HTML_TREE_MAX_DEPTH) return root;
    const parent = stack.at(-1)!;
    const element: HtmlElement = {
      tag,
      attrs: parsed.attrs,
      start: lt,
      startTagEnd: parsed.end,
      closeStart: -1,
      end: parsed.end,
      parent,
      children: [],
    };
    parent.children.push(element);
    index = parsed.end;
    if (parsed.selfClosing || VOID_TAGS.has(tag)) continue;
    if (RAW_TEXT_TAGS.has(tag)) {
      const raw = findRawTextEnd(source, parsed.end, tag);
      if (raw) {
        element.closeStart = raw.closeStart;
        element.end = raw.end;
        index = raw.end;
      } else {
        element.end = source.length;
        index = source.length;
      }
      continue;
    }
    stack.push(element);
  }
  while (stack.length > 1) closeTop(source.length, -1);
  return root;
}

export function attribute(element: HtmlElement, name: string): HtmlAttribute | undefined {
  return element.attrs.find((item) => item.name === name);
}

/** Every element in document order. */
export function allElements(root: HtmlElement): HtmlElement[] {
  const out: HtmlElement[] = [];
  const visit = (node: HtmlElement): void => {
    for (const child of node.children) {
      out.push(child);
      visit(child);
    }
  };
  visit(root);
  return out;
}

/** The text of the source between an element's tags, without decoding entities. */
export function innerSource(source: string, element: HtmlElement): string {
  if (element.closeStart < 0) return "";
  return source.slice(element.startTagEnd, element.closeStart);
}
