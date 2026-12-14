import { toHex } from "./design-tokens";
import { allElements, attribute, innerSource, scanHtml, type HtmlElement } from "./html-tree";

/**
 * A static accessibility check for one HTML design. It reads the source; it does not render, run
 * script or apply media queries, so it cannot see layout, focus order, computed styles from
 * complex selectors, images, or anything a script adds. A clean result means "no problem found in
 * what could be checked", never "accessible". Original Amble code that follows WCAG 2.2 wording; it
 * does not include or call axe-core.
 */

export type A11ySeverity = "error" | "warning" | "info";

export interface A11yFinding {
  severity: A11ySeverity;
  /** Stable machine code such as `image-alt` or `color-contrast`. */
  code: string;
  /** CSS-style path to the element, for example `main > section:nth-of-type(2) > h2`. */
  path: string;
  message: string;
  /** WCAG success criterion, when one applies. */
  wcag?: string;
  /** 1-based line of the element in the checked source. */
  line: number;
}

export interface A11yReport {
  findings: A11yFinding[];
  summary: {
    errors: number;
    warnings: number;
    infos: number;
    elements: number;
    contrastChecked: number;
    /** Text elements whose colours could not be resolved from the source. */
    contrastSkipped: number;
  };
  /** Plain statement of what this check cannot see. Always present. */
  limits: string;
  truncated: boolean;
}

export const A11Y_MAX_FINDINGS = 200;
export const A11Y_LIMITS =
  "Static check of the HTML and its <style> rules. It cannot see rendered layout, focus order, media queries, scripts, image contents, or colours set by complex selectors, so passing it does not make a design accessible. Review with a keyboard and a screen reader as well.";

// --- Colour ----------------------------------------------------------------------------------

interface Rgb {
  r: number;
  g: number;
  b: number;
}

const NAMED: Record<string, string> = {
  white: "#ffffff",
  black: "#000000",
  red: "#ff0000",
  blue: "#0000ff",
  green: "#008000",
  gray: "#808080",
  grey: "#808080",
  silver: "#c0c0c0",
  yellow: "#ffff00",
  orange: "#ffa500",
  navy: "#000080",
  purple: "#800080",
};

function parseColor(value: string): Rgb | null {
  const text = value.trim().toLowerCase();
  const hex = toHex(NAMED[text] ?? text);
  if (!hex || hex.length !== 7) return null; // Alpha colours depend on what is behind them.
  return {
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  };
}

function luminance({ r, g, b }: Rgb): number {
  const lin = (channel: number) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio between two colours, from 1 to 21. */
export function contrastRatio(foreground: string, background: string): number | null {
  const a = parseColor(foreground);
  const b = parseColor(background);
  if (!a || !b) return null;
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

// --- CSS -------------------------------------------------------------------------------------

interface Rule {
  tag: string | null;
  id: string | null;
  classes: string[];
  specificity: number;
  order: number;
  declarations: Map<string, string>;
}

function parseDeclarations(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const part of text.split(";")) {
    const index = part.indexOf(":");
    if (index < 1) continue;
    map.set(
      part.slice(0, index).trim().toLowerCase(),
      part
        .slice(index + 1)
        .replace(/!important/giu, "")
        .trim(),
    );
  }
  return map;
}

/** Top-level rules with a single simple selector. At-rules and complex selectors are skipped. */
function parseRules(css: string): { rules: Rule[]; variables: Map<string, string> } {
  const rules: Rule[] = [];
  const variables = new Map<string, string>();
  const clean = css.replace(/\/\*[\s\S]*?\*\//gu, "");
  let index = 0;
  let order = 0;
  while (index < clean.length) {
    const open = clean.indexOf("{", index);
    if (open < 0) break;
    const head = clean.slice(index, open).trim();
    let depth = 1;
    let cursor = open + 1;
    while (cursor < clean.length && depth > 0) {
      if (clean[cursor] === "{") depth += 1;
      else if (clean[cursor] === "}") depth -= 1;
      cursor += 1;
    }
    const body = clean.slice(open + 1, cursor - 1);
    index = cursor;
    if (head.startsWith("@")) continue;
    const declarations = parseDeclarations(body);
    const collectRootVariables = () => {
      for (const [name, value] of declarations)
        if (name.startsWith("--")) variables.set(name, value);
    };
    for (const selector of head.split(",").map((item) => item.trim())) {
      if (selector === ":root" || selector === "html" || selector === "body" || selector === "*")
        collectRootVariables();
      const match = /^([a-z][a-z0-9-]*)?((?:[.#][\w-]+)*)$/iu.exec(selector);
      if (!match || (!match[1] && !match[2])) continue;
      const parts = [...match[2].matchAll(/([.#])([\w-]+)/gu)];
      const ids = parts.filter((part) => part[1] === "#");
      const classes = parts.filter((part) => part[1] === ".").map((part) => part[2]);
      rules.push({
        tag: match[1]?.toLowerCase() ?? null,
        id: ids[0]?.[2] ?? null,
        classes,
        specificity: ids.length * 100 + classes.length * 10 + (match[1] ? 1 : 0),
        order: order++,
        declarations,
      });
    }
  }
  return { rules, variables };
}

function resolveVariables(value: string, variables: ReadonlyMap<string, string>): string {
  let output = value;
  for (let pass = 0; pass < 5 && output.includes("var("); pass += 1) {
    output = output.replace(
      /var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/gu,
      (_all, name: string, fallback?: string) => variables.get(name) ?? fallback ?? "",
    );
  }
  return output;
}

// --- Walk ------------------------------------------------------------------------------------

const TEXT_BLOCKS = new Set([
  "p",
  "span",
  "a",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "button",
  "label",
  "td",
  "th",
  "div",
  "blockquote",
  "small",
  "strong",
  "em",
  "figcaption",
  "dt",
  "dd",
]);
const LANDMARKS = new Set(["main", "nav", "header", "footer", "aside"]);

function lineOf(source: string, offset: number): number {
  let line = 1;
  for (let index = 0; index < offset && index < source.length; index += 1)
    if (source.charCodeAt(index) === 10) line += 1;
  return line;
}

function textOf(source: string, element: HtmlElement): string {
  return innerSource(source, element)
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/giu, "")
    .replace(/<[^>]*>/gu, " ")
    .replace(/&nbsp;/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

function ownText(source: string, element: HtmlElement): string {
  let text = innerSource(source, element);
  for (const child of element.children) {
    text = text.replace(source.slice(child.start, child.end), " ");
  }
  return text
    .replace(/<[^>]*>/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

function pathOf(element: HtmlElement): string {
  const parts: string[] = [];
  for (let node: HtmlElement | null = element; node && !node.root; node = node.parent) {
    if (node.tag === "html" || node.tag === "body") {
      parts.unshift(node.tag);
      continue;
    }
    const siblings = node.parent?.children.filter((item) => item.tag === node!.tag) ?? [];
    parts.unshift(
      siblings.length > 1 ? `${node.tag}:nth-of-type(${siblings.indexOf(node) + 1})` : node.tag,
    );
  }
  return parts.join(" > ").slice(0, 200) || element.tag;
}

function attributeValue(element: HtmlElement, name: string): string | null {
  const found = attribute(element, name);
  return found ? (found.value ?? "") : null;
}

function hasName(source: string, element: HtmlElement): boolean {
  if (
    (attributeValue(element, "aria-label") ?? "").trim() ||
    (attributeValue(element, "aria-labelledby") ?? "").trim()
  )
    return true;
  if ((attributeValue(element, "title") ?? "").trim()) return true;
  if (textOf(source, element)) return true;
  return allElements(element).some(
    (child) =>
      (child.tag === "img" && (attributeValue(child, "alt") ?? "").trim() !== "") ||
      (child.tag === "svg" && Boolean((attributeValue(child, "aria-label") ?? "").trim())) ||
      Boolean((attributeValue(child, "aria-label") ?? "").trim()),
  );
}

export function checkAccessibility(source: string): A11yReport {
  const root = scanHtml(source);
  const elements = allElements(root);
  const findings: A11yFinding[] = [];
  let truncated = false;
  const add = (
    element: HtmlElement,
    severity: A11ySeverity,
    code: string,
    message: string,
    wcag?: string,
  ) => {
    if (findings.length >= A11Y_MAX_FINDINGS) {
      truncated = true;
      return;
    }
    findings.push({
      severity,
      code,
      path: pathOf(element),
      message,
      wcag,
      line: lineOf(source, element.start),
    });
  };

  const html = elements.find((item) => item.tag === "html");
  const anchor = html ?? elements[0] ?? root;
  if (html && !(attributeValue(html, "lang") ?? "").trim()) {
    add(
      html,
      "error",
      "html-lang",
      "The page does not declare a language. Add lang to <html> so screen readers pronounce it correctly.",
      "3.1.1",
    );
  }
  if (html && !elements.some((item) => item.tag === "title" && textOf(source, item))) {
    add(html, "warning", "document-title", "The page has no <title>.", "2.4.2");
  }
  const viewport = elements.find(
    (item) => item.tag === "meta" && attributeValue(item, "name")?.toLowerCase() === "viewport",
  );
  if (
    viewport &&
    /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/iu.test(
      attributeValue(viewport, "content") ?? "",
    )
  ) {
    add(
      viewport,
      "error",
      "meta-viewport",
      "The viewport blocks zooming (user-scalable=no or maximum-scale=1).",
      "1.4.4",
    );
  }

  const ids = new Map<string, HtmlElement>();
  const labelFor = new Set(
    elements
      .filter((item) => item.tag === "label")
      .map((item) => attributeValue(item, "for") ?? "")
      .filter(Boolean),
  );
  let lastHeading = 0;
  let h1Count = 0;
  for (const element of elements) {
    const id = attributeValue(element, "id");
    if (id) {
      if (ids.has(id))
        add(element, "error", "duplicate-id", `The id "${id}" is used more than once.`, "4.1.1");
      else ids.set(id, element);
    }
    const hidden =
      attributeValue(element, "aria-hidden") === "true" ||
      attribute(element, "hidden") !== undefined;
    const tab = Number.parseInt(attributeValue(element, "tabindex") ?? "", 10);
    if (tab > 0)
      add(
        element,
        "warning",
        "tabindex-positive",
        "A positive tabindex overrides the natural focus order.",
        "2.4.3",
      );

    if (element.tag === "img" && !hidden) {
      const alt = attributeValue(element, "alt");
      if (
        alt === null &&
        attributeValue(element, "role") !== "presentation" &&
        attributeValue(element, "role") !== "none"
      ) {
        add(
          element,
          "error",
          "image-alt",
          'The image has no alt attribute. Describe it, or use alt="" if it is decorative.',
          "1.1.1",
        );
      }
    }
    if (element.tag === "a" && !hidden && attribute(element, "href") && !hasName(source, element)) {
      add(element, "error", "link-name", "The link has no text or accessible name.", "2.4.4");
    }
    if (element.tag === "button" && !hidden && !hasName(source, element)) {
      add(element, "error", "button-name", "The button has no text or accessible name.", "4.1.2");
    }
    if (
      !hidden &&
      (element.tag === "select" ||
        element.tag === "textarea" ||
        (element.tag === "input" &&
          !["hidden", "submit", "button", "reset", "image"].includes(
            (attributeValue(element, "type") ?? "text").toLowerCase(),
          )))
    ) {
      const labelled =
        (attributeValue(element, "aria-label") ?? "").trim() ||
        (attributeValue(element, "aria-labelledby") ?? "").trim() ||
        (attributeValue(element, "title") ?? "").trim() ||
        (id && labelFor.has(id)) ||
        (() => {
          for (let node = element.parent; node && !node.root; node = node.parent)
            if (node.tag === "label") return true;
          return false;
        })();
      if (!labelled) add(element, "error", "form-label", "The form field has no label.", "3.3.2");
    }
    if (
      element.tag === "svg" &&
      !hidden &&
      attributeValue(element, "role") === "img" &&
      !hasName(source, element)
    ) {
      add(
        element,
        "warning",
        "svg-img-alt",
        'An SVG with role="img" needs an aria-label or title.',
        "1.1.1",
      );
    }
    const heading = /^h([1-6])$/u.exec(element.tag);
    if (heading && !hidden) {
      const level = Number(heading[1]);
      if (!textOf(source, element))
        add(element, "error", "empty-heading", "The heading is empty.", "2.4.6");
      if (level === 1) h1Count += 1;
      if (lastHeading > 0 && level > lastHeading + 1) {
        add(
          element,
          "warning",
          "heading-order",
          `The heading jumps from h${lastHeading} to h${level}.`,
          "1.3.1",
        );
      }
      lastHeading = level;
    }
    if (element.tag === "iframe" && !(attributeValue(element, "title") ?? "").trim()) {
      add(element, "warning", "frame-title", "The frame has no title.", "4.1.2");
    }
    if (
      element.tag === "table" &&
      !elements.some((item) => item.tag === "th" && isInside(item, element))
    ) {
      add(
        element,
        "info",
        "table-headers",
        "The table has no header cells (<th>). Ignore this for layout tables.",
        "1.3.1",
      );
    }
  }
  if (h1Count === 0 && elements.some((item) => /^h[1-6]$/u.test(item.tag))) {
    add(anchor, "warning", "page-has-h1", "The page has headings but no h1.", "2.4.6");
  } else if (h1Count > 1) {
    add(anchor, "info", "multiple-h1", `The page has ${h1Count} h1 headings.`, "2.4.6");
  }
  if (
    html &&
    elements.some((item) => item.tag === "body") &&
    !elements.some((item) => item.tag === "main" || attributeValue(item, "role") === "main") &&
    elements.some((item) => LANDMARKS.has(item.tag) || /^h[1-6]$/u.test(item.tag))
  ) {
    add(
      anchor,
      "info",
      "landmark-main",
      "The page has no <main> landmark, which lets keyboard users skip to the content.",
      "1.3.1",
    );
  }

  const contrast = checkContrast(source, elements, add);
  const count = (severity: A11ySeverity) =>
    findings.filter((item) => item.severity === severity).length;
  return {
    findings,
    summary: {
      errors: count("error"),
      warnings: count("warning"),
      infos: count("info"),
      elements: elements.length,
      contrastChecked: contrast.checked,
      contrastSkipped: contrast.skipped,
    },
    limits: A11Y_LIMITS,
    truncated,
  };
}

function isInside(node: HtmlElement, ancestor: HtmlElement): boolean {
  for (let current = node.parent; current; current = current.parent)
    if (current === ancestor) return true;
  return false;
}

function checkContrast(
  source: string,
  elements: readonly HtmlElement[],
  add: (
    element: HtmlElement,
    severity: A11ySeverity,
    code: string,
    message: string,
    wcag?: string,
  ) => void,
): { checked: number; skipped: number } {
  const css = elements
    .filter((item) => item.tag === "style")
    .map((item) => innerSource(source, item))
    .join("\n");
  const { rules, variables } = parseRules(css);
  const matching = new Map<HtmlElement, Rule[]>();
  const rulesFor = (element: HtmlElement): Rule[] => {
    let found = matching.get(element);
    if (!found) {
      const classes = new Set(
        (attributeValue(element, "class") ?? "").split(/\s+/u).filter(Boolean),
      );
      const id = attributeValue(element, "id");
      found = rules
        .filter(
          (rule) =>
            (!rule.tag || rule.tag === element.tag) &&
            (!rule.id || rule.id === id) &&
            rule.classes.every((name) => classes.has(name)),
        )
        .sort((a, b) => a.specificity - b.specificity || a.order - b.order);
      matching.set(element, found);
    }
    return found;
  };
  const declared = (element: HtmlElement, property: string): string | null => {
    const inline = parseDeclarations(attributeValue(element, "style") ?? "").get(property);
    if (inline !== undefined) return resolveVariables(inline, variables);
    let result: string | null = null;
    for (const rule of rulesFor(element)) {
      const found = rule.declarations.get(property);
      if (found !== undefined) result = resolveVariables(found, variables);
    }
    return result;
  };
  const backgroundOf = (element: HtmlElement): string | null => {
    for (let node: HtmlElement | null = element; node && !node.root; node = node.parent) {
      const background = declared(node, "background-color") ?? declared(node, "background");
      if (background === null || background === "") continue;
      if (/gradient|url\(/iu.test(background)) return null;
      if (background === "transparent" || background === "none") continue;
      return parseColor(background) ? background : null;
    }
    return "#ffffff";
  };
  const inherited = (element: HtmlElement, property: string): string | null => {
    for (let node: HtmlElement | null = element; node && !node.root; node = node.parent) {
      const found = declared(node, property);
      if (found !== null && found !== "inherit") return found;
    }
    return null;
  };
  const sizeOf = (element: HtmlElement): number => {
    const chain: HtmlElement[] = [];
    for (let node: HtmlElement | null = element; node && !node.root; node = node.parent)
      chain.unshift(node);
    let size = 16;
    for (const node of chain) {
      const raw = declared(node, "font-size");
      if (!raw) continue;
      const match = /^(-?[\d.]+)(px|rem|em|pt)$/iu.exec(raw);
      if (!match) continue;
      const amount = Number.parseFloat(match[1]);
      size =
        match[2].toLowerCase() === "px"
          ? amount
          : match[2].toLowerCase() === "pt"
            ? (amount * 4) / 3
            : match[2].toLowerCase() === "rem"
              ? amount * 16
              : amount * size;
    }
    return size;
  };

  let checked = 0;
  let skipped = 0;
  for (const element of elements) {
    if (!TEXT_BLOCKS.has(element.tag)) continue;
    if (
      attributeValue(element, "aria-hidden") === "true" ||
      attribute(element, "hidden") !== undefined
    )
      continue;
    if (!ownText(source, element)) continue;
    const foreground = inherited(element, "color");
    const background = backgroundOf(element);
    // Default text is black on white, which always passes, so only authored colours are checked.
    if (foreground === null && background === "#ffffff") continue;
    const text = foreground ?? "#000000";
    const ratio = background === null ? null : contrastRatio(text, background);
    if (ratio === null) {
      skipped += 1;
      continue;
    }
    checked += 1;
    const size = sizeOf(element);
    const weight = Number.parseInt(inherited(element, "font-weight") ?? "", 10);
    const bold = (inherited(element, "font-weight") ?? "") === "bold" || weight >= 700;
    const large = size >= 24 || (bold && size >= 18.66);
    const need = large ? 3 : 4.5;
    if (ratio < need) {
      add(
        element,
        "error",
        "color-contrast",
        `Text contrast is ${ratio.toFixed(2)}:1 (${text} on ${background}); ${large ? "large text" : "text"} needs ${need}:1.`,
        "1.4.3",
      );
    }
  }
  return { checked, skipped };
}
