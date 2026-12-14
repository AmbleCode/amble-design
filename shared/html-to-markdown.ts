/**
 * HTML to Markdown for the Export menu. Original Amble code: a tolerant tokenizer, a small tree
 * builder and a block/inline renderer. It reads document text and structure (headings,
 * paragraphs, lists, links, images, tables, code, quotes). It does not read layout, colour or
 * script, so a Markdown export is a text outline of the design, not a visual copy.
 */

interface TextNode {
  type: "text";
  text: string;
}

interface ElementNode {
  type: "el";
  tag: string;
  attrs: Record<string, string>;
  children: Node[];
}

type Node = TextNode | ElementNode;

export interface MarkdownOptions {
  /** Prepended as an H1 when the document has no H1 of its own. */
  title?: string;
  /** Separate top-level `section` and `.slide` elements with a horizontal rule. */
  deck?: boolean;
}

export const MARKDOWN_MAX_INPUT = 2_100_000;

const VOID = new Set([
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
const RAW_TEXT = new Set(["script", "style", "textarea", "title"]);
const SKIPPED = new Set([
  "head",
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "canvas",
  "iframe",
  "object",
  "embed",
  "video",
  "audio",
  "select",
  "datalist",
  "link",
  "meta",
  "title",
  "base",
  "input",
  "textarea",
]);
const BLOCK = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "body",
  "dd",
  "details",
  "dialog",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hgroup",
  "hr",
  "html",
  "li",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "summary",
  "table",
  "ul",
]);
const INLINE_WRAPPERS = new Set([
  "a",
  "span",
  "label",
  "button",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "small",
  "mark",
  "sub",
  "sup",
  "del",
  "s",
  "strike",
  "code",
  "abbr",
  "cite",
  "q",
  "time",
  "font",
]);
const CLOSES_PARAGRAPH = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "div",
  "dl",
  "fieldset",
  "figure",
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
const MAX_DEPTH = 200;

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  copy: "©",
  reg: "®",
  trade: "™",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  bull: "•",
  middot: "·",
  times: "×",
  rarr: "→",
  larr: "←",
  euro: "€",
  pound: "£",
  yen: "¥",
  deg: "°",
  laquo: "«",
  raquo: "»",
  check: "✓",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/giu, (whole, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1].toLowerCase() === "x"
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      if (
        !Number.isFinite(code) ||
        code <= 0 ||
        code > 0x10ffff ||
        (code >= 0xd800 && code < 0xe000)
      )
        return "";
      return String.fromCodePoint(code);
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

function parseAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const pattern = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu;
  for (const match of source.matchAll(pattern)) {
    attrs[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attrs;
}

function parseHtml(html: string): ElementNode {
  const root: ElementNode = { type: "el", tag: "#root", attrs: {}, children: [] };
  const stack: ElementNode[] = [root];
  const top = () => stack[stack.length - 1];
  const append = (node: Node) => top().children.push(node);
  const closeUntil = (predicate: (tag: string) => boolean, stopAt: (tag: string) => boolean) => {
    for (let index = stack.length - 1; index > 0; index -= 1) {
      const tag = stack[index].tag;
      if (stopAt(tag)) return;
      if (predicate(tag)) {
        stack.length = index;
        return;
      }
    }
  };

  let position = 0;
  const length = html.length;
  while (position < length) {
    const open = html.indexOf("<", position);
    if (open < 0) {
      append({ type: "text", text: html.slice(position) });
      break;
    }
    if (open > position) append({ type: "text", text: html.slice(position, open) });
    if (html.startsWith("<!--", open)) {
      const end = html.indexOf("-->", open + 4);
      position = end < 0 ? length : end + 3;
      continue;
    }
    if (html[open + 1] === "!" || html[open + 1] === "?") {
      const end = html.indexOf(">", open);
      position = end < 0 ? length : end + 1;
      continue;
    }
    const closing = html[open + 1] === "/";
    const nameMatch = /^[a-zA-Z][a-zA-Z0-9:-]*/u.exec(
      html.slice(open + (closing ? 2 : 1), open + 40),
    );
    if (!nameMatch) {
      append({ type: "text", text: "<" });
      position = open + 1;
      continue;
    }
    const tag = nameMatch[0].toLowerCase();
    // Find the end of the tag, honouring quoted attribute values that contain ">".
    let cursor = open + (closing ? 2 : 1) + nameMatch[0].length;
    let quote = "";
    while (cursor < length) {
      const char = html[cursor];
      if (quote) {
        if (char === quote) quote = "";
      } else if (char === '"' || char === "'") quote = char;
      else if (char === ">") break;
      cursor += 1;
    }
    const attributeSource = html.slice(open + 1 + (closing ? 1 : 0) + nameMatch[0].length, cursor);
    position = Math.min(length, cursor + 1);

    if (closing) {
      for (let index = stack.length - 1; index > 0; index -= 1) {
        if (stack[index].tag === tag) {
          stack.length = index;
          break;
        }
      }
      continue;
    }

    if (tag === "li")
      closeUntil(
        (name) => name === "li",
        (name) => name === "ul" || name === "ol",
      );
    else if (tag === "tr")
      closeUntil(
        (name) => name === "tr",
        (name) => name === "table",
      );
    else if (tag === "td" || tag === "th")
      closeUntil(
        (name) => name === "td" || name === "th",
        (name) => name === "tr" || name === "table",
      );
    else if (tag === "dt" || tag === "dd")
      closeUntil(
        (name) => name === "dt" || name === "dd",
        (name) => name === "dl",
      );
    else if (tag === "thead" || tag === "tbody" || tag === "tfoot")
      closeUntil(
        (name) => name === "thead" || name === "tbody" || name === "tfoot",
        (name) => name === "table",
      );
    if (CLOSES_PARAGRAPH.has(tag) && top().tag === "p") stack.pop();

    const selfClosing = /\/\s*$/u.test(attributeSource);
    const element: ElementNode = {
      type: "el",
      tag,
      attrs: parseAttributes(attributeSource),
      children: [],
    };
    append(element);
    if (RAW_TEXT.has(tag) && !selfClosing) {
      const end = html.toLowerCase().indexOf(`</${tag}`, position);
      const stop = end < 0 ? length : end;
      if (tag === "title" || tag === "textarea")
        element.children.push({ type: "text", text: html.slice(position, stop) });
      const close = end < 0 ? -1 : html.indexOf(">", end);
      position = close < 0 ? length : close + 1;
      continue;
    }
    if (!VOID.has(tag) && !selfClosing && stack.length < MAX_DEPTH) stack.push(element);
  }
  return root;
}

function isHidden(element: ElementNode): boolean {
  if ("hidden" in element.attrs || element.attrs["aria-hidden"] === "true") return true;
  return /display\s*:\s*none|visibility\s*:\s*hidden/iu.test(element.attrs.style ?? "");
}

const blockCache = new WeakMap<ElementNode, boolean>();

function hasBlockDescendant(element: ElementNode): boolean {
  const cached = blockCache.get(element);
  if (cached !== undefined) return cached;
  const result = element.children.some(
    (child) =>
      child.type === "el" &&
      !SKIPPED.has(child.tag) &&
      (BLOCK.has(child.tag) || hasBlockDescendant(child)),
  );
  blockCache.set(element, result);
  return result;
}

function isBlock(node: Node): node is ElementNode {
  if (node.type !== "el") return false;
  if (BLOCK.has(node.tag)) return true;
  return INLINE_WRAPPERS.has(node.tag) && hasBlockDescendant(node);
}

function escapeText(text: string): string {
  return text
    .replace(/\\/gu, "\\\\")
    .replace(/([*`[\]<])/gu, "\\$1")
    .replace(/(^|[^\p{L}\p{N}])_|_([^\p{L}\p{N}]|$)/gu, (whole) => whole.replace("_", "\\_"));
}

function escapeLineStart(line: string): string {
  return line.replace(
    /^(\s*)([#>+-]|\d+[.)])(\s|$)/u,
    (_whole, space: string, marker: string, after: string) =>
      `${space}${marker.length > 1 && /\d/u.test(marker) ? marker.replace(/([.)])$/u, "\\$1") : `\\${marker}`}${after}`,
  );
}

function wrapInline(marker: string, inner: string): string {
  const match = /^(\s*)([\s\S]*?)(\s*)$/u.exec(inner);
  if (!match || !match[2]) return inner;
  return `${match[1]}${marker}${match[2]}${marker}${match[3]}`;
}

const HARD_BREAK = "\u0000";

function textOf(nodes: readonly Node[]): string {
  return nodes
    .map((node) =>
      node.type === "text"
        ? decodeEntities(node.text)
        : SKIPPED.has(node.tag)
          ? ""
          : textOf(node.children),
    )
    .join("");
}

function safeHref(value: string | undefined): string | null {
  const href = value?.trim();
  if (!href || href.startsWith("#") || /^(javascript|vbscript|data):/iu.test(href)) return null;
  return href.replace(/\s/gu, "%20").replace(/\)/gu, "%29").replace(/\(/gu, "%28");
}

function renderInline(nodes: readonly Node[]): string {
  let output = "";
  for (const node of nodes) {
    if (node.type === "text") {
      output += escapeText(decodeEntities(node.text).replace(/[\s ]+/gu, " "));
      continue;
    }
    if (SKIPPED.has(node.tag) || isHidden(node)) continue;
    const inner = () => renderInline(node.children);
    switch (node.tag) {
      case "br":
        output += HARD_BREAK;
        break;
      case "img": {
        const alt = (node.attrs.alt ?? "").trim();
        const source = node.attrs.src ?? "";
        if (!source || /^data:/iu.test(source))
          output += alt ? `*[image: ${escapeText(alt)}]*` : "";
        else
          output += `![${escapeText(alt)}](${source.replace(/\s/gu, "%20").replace(/\)/gu, "%29")})`;
        break;
      }
      case "a": {
        const text = inner();
        const href = safeHref(node.attrs.href);
        output += href && text.trim() ? `[${text.trim()}](${href})` : text;
        break;
      }
      case "strong":
      case "b":
        output += wrapInline("**", inner());
        break;
      case "em":
      case "i":
      case "cite":
        output += wrapInline("*", inner());
        break;
      case "del":
      case "s":
      case "strike":
        output += wrapInline("~~", inner());
        break;
      case "code": {
        const code = textOf(node.children).replace(/\s+/gu, " ").trim();
        if (!code) break;
        const fence = code.includes("`") ? "``" : "`";
        output += `${fence}${code.startsWith("`") || code.endsWith("`") ? ` ${code} ` : code}${fence}`;
        break;
      }
      default:
        output += inner();
    }
  }
  return output;
}

function finishInline(text: string): string {
  return text
    .replace(/[ \t]+/gu, " ")
    .split(HARD_BREAK)
    .map((part) => part.trim())
    .filter((part, index, parts) => part !== "" || (index > 0 && index < parts.length - 1))
    .join("  \n");
}

function paragraph(nodes: readonly Node[]): string {
  return finishInline(renderInline(nodes)).split("\n").map(escapeLineStart).join("\n").trim();
}

interface Context {
  options: MarkdownOptions;
  /** Set while rendering a deck's top level so only the first slide skips the separator. */
  slides: { count: number };
}

function isSlide(element: ElementNode): boolean {
  return element.tag === "section" || /(^|\s)slide(\s|$)/u.test(element.attrs.class ?? "");
}

function renderBlocks(children: readonly Node[], context: Context): string[] {
  const output: string[] = [];
  let run: Node[] = [];
  const flush = () => {
    if (run.length === 0) return;
    const text = paragraph(run);
    if (text) output.push(text);
    run = [];
  };
  for (const child of children) {
    if (child.type === "el" && (SKIPPED.has(child.tag) || isHidden(child))) continue;
    if (isBlock(child)) {
      flush();
      output.push(...renderBlockElement(child, context));
    } else run.push(child);
  }
  flush();
  return output;
}

function indent(text: string, prefix: string, first = prefix): string {
  return text
    .split("\n")
    .map((line, index) => (line === "" ? "" : `${index === 0 ? first : prefix}${line}`))
    .join("\n");
}

function renderList(element: ElementNode, context: Context): string {
  const ordered = element.tag === "ol";
  const start = ordered ? Number.parseInt(element.attrs.start ?? "1", 10) || 1 : 1;
  const items: string[] = [];
  let number = start;
  for (const child of element.children) {
    if (child.type !== "el" || child.tag !== "li") {
      if (child.type === "text" && child.text.trim() === "") continue;
      if (child.type === "el" && (SKIPPED.has(child.tag) || isHidden(child))) continue;
      const loose = renderBlocks([child], context).join("\n\n");
      if (loose) items.push(indent(loose, "  ", ordered ? `${number++}. ` : "- "));
      continue;
    }
    if (isHidden(child)) continue;
    const blocks = renderBlocks(child.children, context);
    let body = "";
    blocks.forEach((block, index) => {
      if (index === 0) body = block;
      else body += /^(\s*)([-*+]|\d+[.)])\s/u.test(block) ? `\n${block}` : `\n\n${block}`;
    });
    const marker = ordered ? `${number}. ` : "- ";
    number += 1;
    items.push(indent(body || "", " ".repeat(marker.length), marker));
  }
  return items.join("\n");
}

function tableRows(element: ElementNode): ElementNode[] {
  const rows: ElementNode[] = [];
  const walk = (node: ElementNode) => {
    for (const child of node.children) {
      if (child.type !== "el" || child.tag === "table") continue;
      if (child.tag === "tr") rows.push(child);
      else if (child.tag === "thead" || child.tag === "tbody" || child.tag === "tfoot") walk(child);
    }
  };
  walk(element);
  return rows;
}

function renderTable(element: ElementNode): string {
  const rows = tableRows(element)
    .map((row) =>
      row.children
        .filter(
          (cell): cell is ElementNode =>
            cell.type === "el" && (cell.tag === "td" || cell.tag === "th"),
        )
        .map((cell) =>
          finishInline(renderInline(cell.children))
            .replace(/\n+/gu, " ")
            .replace(/\|/gu, "\\|")
            .trim(),
        ),
    )
    .filter((cells) => cells.length > 0);
  if (rows.length === 0) return "";
  const columns = Math.max(...rows.map((row) => row.length));
  const pad = (row: string[]) => [
    ...row,
    ...Array.from({ length: columns - row.length }, () => ""),
  ];
  const line = (row: string[]) => `| ${pad(row).join(" | ")} |`;
  const [header, ...body] = rows;
  return [
    line(header),
    `| ${Array.from({ length: columns }, () => "---").join(" | ")} |`,
    ...body.map(line),
  ].join("\n");
}

function renderBlockElement(element: ElementNode, context: Context): string[] {
  const { tag } = element;
  if (/^h[1-6]$/u.test(tag)) {
    const text = finishInline(renderInline(element.children))
      .replace(/\s*\n\s*/gu, " ")
      .trim();
    return text ? [`${"#".repeat(Number(tag[1]))} ${text}`] : [];
  }
  switch (tag) {
    case "hr":
      return ["---"];
    case "ul":
    case "ol": {
      const list = renderList(element, context);
      return list ? [list] : [];
    }
    case "li":
      return renderBlocks(element.children, context);
    case "blockquote": {
      const inner = renderBlocks(element.children, context).join("\n\n");
      return inner
        ? [
            inner
              .split("\n")
              .map((line) => (line ? `> ${line}` : ">"))
              .join("\n"),
          ]
        : [];
    }
    case "pre": {
      const code = textOf(element.children).replace(/^\n/u, "").replace(/\s+$/u, "");
      if (!code) return [];
      const inner = element.children.find(
        (child): child is ElementNode => child.type === "el" && child.tag === "code",
      );
      const language =
        /(?:^|\s)(?:language|lang)-([\w+-]+)/u.exec(
          inner?.attrs.class ?? element.attrs.class ?? "",
        )?.[1] ?? "";
      const fence = code.includes("```") ? "~~~~" : "```";
      return [`${fence}${language}\n${code}\n${fence}`];
    }
    case "table": {
      const table = renderTable(element);
      return table ? [table] : [];
    }
    case "dl": {
      const out: string[] = [];
      for (const child of element.children) {
        if (child.type !== "el") continue;
        if (child.tag === "dt") out.push(wrapInline("**", paragraph(child.children)));
        else if (child.tag === "dd") out.push(...renderBlocks(child.children, context));
      }
      return out.filter(Boolean);
    }
    case "summary": {
      const text = paragraph(element.children);
      return text ? [wrapInline("**", text)] : [];
    }
    default: {
      if (INLINE_WRAPPERS.has(tag)) return renderBlocks(element.children, context);
      const inner = renderBlocks(element.children, context);
      if (context.options.deck && isSlide(element) && inner.length > 0) {
        context.slides.count += 1;
        return context.slides.count > 1 ? ["---", ...inner] : inner;
      }
      return inner;
    }
  }
}

function findFirst(node: ElementNode, tag: string): ElementNode | null {
  for (const child of node.children) {
    if (child.type !== "el") continue;
    if (child.tag === tag) return child;
    const found = findFirst(child, tag);
    if (found) return found;
  }
  return null;
}

/** Convert a design's HTML to GitHub-flavoured Markdown. Never throws for malformed HTML. */
export function htmlToMarkdown(html: string, options: MarkdownOptions = {}): string {
  const source = html.length > MARKDOWN_MAX_INPUT ? html.slice(0, MARKDOWN_MAX_INPUT) : html;
  const root = parseHtml(source);
  const body = findFirst(root, "body") ?? root;
  const blocks = renderBlocks(body.children, { options, slides: { count: 0 } });
  const title = options.title?.trim();
  if (title && !blocks.some((block) => block.startsWith("# ")))
    blocks.unshift(`# ${escapeText(title).replace(/\n/gu, " ")}`);
  const text = blocks
    .join("\n\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
  return text ? `${text}\n` : "";
}
