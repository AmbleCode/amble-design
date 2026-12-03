/**
 * DESIGN.md validator for the workspace baton. Original Amble code, re-derived from two public
 * conventions rather than ported:
 *
 * - The design-system package guide (each package's USAGE.md): prose
 *   sections that cover theme, colour, type, layout, components, motion, accessibility and
 *   anti-patterns, at least seven H2 headings, values that agents can copy.
 * - The frontmatter layout used by Google's DESIGN.md spec: optional YAML with
 *   `name`, `colors`, `typography`, `rounded`, `spacing`, `components`.
 *
 * The frontmatter reader understands the YAML subset those files use (nested maps, scalars, block
 * lists, comments, quoted strings). Anything else is reported, not guessed at.
 */

export type DesignMdSeverity = "error" | "warning" | "info";

export interface DesignMdFinding {
  severity: DesignMdSeverity;
  /** Stable machine code, for example `section.empty`. */
  code: string;
  /** Where the finding applies: `frontmatter.colors.brand`, `section.Typography`, `document`. */
  path: string;
  message: string;
  /** 1-based line in the submitted text, when known. */
  line?: number;
}

export interface DesignMdSummary {
  bytes: number;
  lines: number;
  hasFrontmatter: boolean;
  title: string | null;
  /** H2 headings in order. */
  sections: string[];
  colorValues: number;
  errors: number;
  warnings: number;
  infos: number;
}

export interface DesignMdValidation {
  /** True when there are no errors. Warnings and info do not block. */
  ok: boolean;
  findings: DesignMdFinding[];
  summary: DesignMdSummary;
}

export const DESIGN_MD_MAX_CHARS = 200_000;
const FRONTMATTER_MAX_CHARS = 64 * 1024;
const MAX_FINDINGS = 200;

type Scalar = string | number | boolean | null;
type YamlValue = Scalar | YamlValue[] | { [key: string]: YamlValue };
type YamlMap = { [key: string]: YamlValue };

interface YamlResult {
  value: YamlMap;
  problems: { line: number; message: string }[];
}

function isMap(value: unknown): value is YamlMap {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stripComment(line: string): string {
  let quote = "";
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quote) {
      if (char === quote && line[index - 1] !== "\\") quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "#" && (index === 0 || /\s/u.test(line[index - 1])))
      return line.slice(0, index);
  }
  return line;
}

function scalar(text: string): Scalar {
  const value = text.trim();
  if (value === "" || value === "~" || value === "null") return null;
  if (value === "true") return true;
  if (value === "false") return false;
  if (/^-?(?:\d+(?:\.\d+)?|\.\d+)$/u.test(value)) return Number(value);
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    try {
      return JSON.parse(value) as string;
    } catch {
      return value.slice(1, -1);
    }
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/gu, "'");
  }
  return value;
}

/** Parse the YAML subset DESIGN.md frontmatter uses. Reports lines it cannot represent. */
export function parseFrontmatterYaml(text: string): YamlResult {
  const problems: YamlResult["problems"] = [];
  const lines = text.split("\n").map((raw, index) => ({
    number: index + 1,
    raw,
    indent: /^ */u.exec(raw)![0].length,
    content: stripComment(raw).trimEnd().trim(),
  }));
  let position = 0;

  function skipBlank() {
    while (position < lines.length && lines[position].content === "") position += 1;
  }

  function parseBlock(indent: number, depth: number): YamlValue {
    skipBlank();
    if (position >= lines.length || depth > 12) return null;
    if (lines[position].content.startsWith("- ") || lines[position].content === "-") {
      return parseList(lines[position].indent, depth);
    }
    return parseMap(indent, depth);
  }

  function parseList(indent: number, depth: number): YamlValue[] {
    const items: YamlValue[] = [];
    for (;;) {
      skipBlank();
      const line = lines[position];
      if (
        !line ||
        line.indent !== indent ||
        !(line.content.startsWith("- ") || line.content === "-")
      )
        break;
      const rest = line.content.slice(1).trim();
      position += 1;
      if (rest === "") items.push(parseBlock(indent + 1, depth + 1));
      else if (/^[^"'{[][^:]*:(\s|$)/u.test(rest)) {
        problems.push({
          line: line.number,
          message: "Lists of maps are not read; use a map of named tokens.",
        });
        items.push(rest);
      } else items.push(scalar(rest));
    }
    return items;
  }

  function parseMap(indent: number, depth: number): YamlMap {
    const map: YamlMap = {};
    for (;;) {
      skipBlank();
      const line = lines[position];
      if (!line || line.indent < indent) break;
      if (line.indent > indent) {
        problems.push({ line: line.number, message: "Unexpected indentation." });
        position += 1;
        continue;
      }
      const match = /^("[^"]*"|'[^']*'|[^:]+?)\s*:(?:\s+(.*))?$/u.exec(line.content);
      if (!match) {
        problems.push({ line: line.number, message: "Expected `key: value`." });
        position += 1;
        continue;
      }
      const key = String(scalar(match[1]));
      const rest = (match[2] ?? "").trim();
      position += 1;
      if (key in map) problems.push({ line: line.number, message: `Duplicate key "${key}".` });
      if (rest === "") {
        skipBlank();
        const next = lines[position];
        if (
          next &&
          (next.indent > indent || (next.indent === indent && next.content.startsWith("- ")))
        ) {
          map[key] = parseBlock(next.indent, depth + 1);
        } else map[key] = null;
      } else if (rest === "|" || rest === ">" || /^[|>][+-]?$/u.test(rest)) {
        const parts: string[] = [];
        while (
          position < lines.length &&
          (lines[position].raw.trim() === "" || lines[position].indent > indent)
        ) {
          parts.push(lines[position].raw.trim());
          position += 1;
        }
        map[key] = parts.join(rest.startsWith(">") ? " " : "\n").trim();
      } else if (rest.startsWith("{") || rest.startsWith("[")) {
        problems.push({
          line: line.number,
          message: "Inline { } and [ ] values are not read; use indented keys.",
        });
        map[key] = rest;
      } else map[key] = scalar(rest);
    }
    return map;
  }

  skipBlank();
  const first = lines[position];
  const value = first ? parseMap(first.indent, 0) : {};
  return { value, problems };
}

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/iu;
const DIMENSION = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|em|rem|%|vh|vw|pt)$/iu;
const TYPOGRAPHY_KEYS = new Set([
  "fontFamily",
  "fontSize",
  "fontWeight",
  "lineHeight",
  "letterSpacing",
  "fontFeature",
  "fontVariation",
]);
const COMPONENT_KEYS = new Set([
  "backgroundColor",
  "textColor",
  "typography",
  "rounded",
  "padding",
  "size",
  "height",
  "width",
]);
const FRONTMATTER_FIELDS = new Set([
  "version",
  "name",
  "description",
  "colors",
  "typography",
  "rounded",
  "spacing",
  "components",
]);

const TOPICS: readonly { id: string; label: string; heading: RegExp }[] = [
  {
    id: "theme",
    label: "visual theme and atmosphere",
    heading: /theme|atmosphere|overview|brand|style|principles|identity|voice/iu,
  },
  { id: "color", label: "colour roles", heading: /colou?r|palette|surface/iu },
  { id: "typography", label: "typography", heading: /typograph|\bfonts?\b|type scale|typeface/iu },
  {
    id: "layout",
    label: "spacing and layout",
    heading: /layout|spacing|grid|whitespace|space\b/iu,
  },
  {
    id: "components",
    label: "component styling",
    heading: /component|button|card|input|navigation|forms?\b/iu,
  },
  {
    id: "motion",
    label: "motion and interaction",
    heading: /motion|animation|transition|interaction/iu,
  },
  { id: "accessibility", label: "accessibility", heading: /accessib|contrast|a11y/iu },
  {
    id: "rules",
    label: "do and don't rules",
    heading: /do'?s?\b|don'?ts?\b|avoid|anti-?pattern|never|rules|constraints/iu,
  },
];

function finding(
  severity: DesignMdSeverity,
  code: string,
  path: string,
  message: string,
  line?: number,
): DesignMdFinding {
  return line === undefined
    ? { severity, code, path, message }
    : { severity, code, path, message, line };
}

function validateFrontmatter(
  map: YamlMap,
  out: DesignMdFinding[],
  lineOf: (path: string) => number | undefined,
): void {
  const add = (severity: DesignMdSeverity, code: string, path: string, message: string) =>
    out.push(finding(severity, code, `frontmatter.${path}`, message, lineOf(path.split(".")[0])));
  for (const key of Object.keys(map)) {
    if (!FRONTMATTER_FIELDS.has(key)) {
      add(
        "warning",
        "frontmatter.unknown-field",
        key,
        `Unknown top-level field "${key}" is kept as an extension; prefer name, colors, typography, rounded, spacing or components.`,
      );
    }
  }
  if (typeof map.name !== "string" || map.name.trim() === "") {
    add(
      "error",
      "frontmatter.name-missing",
      "name",
      "name is required and must be a non-empty string.",
    );
  }
  if ("version" in map && typeof map.version !== "string") {
    add("error", "frontmatter.version-type", "version", 'version must be a string such as "1.0".');
  }
  if ("description" in map && typeof map.description !== "string") {
    add("error", "frontmatter.description-type", "description", "description must be a string.");
  }
  if ("colors" in map) {
    if (!isMap(map.colors))
      add(
        "error",
        "frontmatter.colors-shape",
        "colors",
        "colors must be a map of token names to hex colours.",
      );
    else {
      for (const [name, value] of Object.entries(map.colors)) {
        if (typeof value !== "string" || !HEX_COLOR.test(value)) {
          add(
            "error",
            "frontmatter.color-value",
            `colors.${name}`,
            `Colour token "${name}" must be a hex value such as "#1a73e8".`,
          );
        }
      }
    }
  }
  if ("typography" in map) {
    if (!isMap(map.typography))
      add(
        "error",
        "frontmatter.typography-shape",
        "typography",
        "typography must be a map of token names to objects.",
      );
    else {
      for (const [name, token] of Object.entries(map.typography)) {
        if (!isMap(token)) {
          add(
            "error",
            "frontmatter.typography-token",
            `typography.${name}`,
            `Typography token "${name}" must be an object with fontFamily and optional fontSize, fontWeight, lineHeight, letterSpacing.`,
          );
          continue;
        }
        for (const key of Object.keys(token)) {
          if (!TYPOGRAPHY_KEYS.has(key))
            add(
              "error",
              "frontmatter.typography-property",
              `typography.${name}.${key}`,
              `Unknown typography property "${key}".`,
            );
        }
        if (typeof token.fontFamily !== "string" || token.fontFamily.trim() === "") {
          add(
            "error",
            "frontmatter.font-family-missing",
            `typography.${name}.fontFamily`,
            "fontFamily is required.",
          );
        }
        for (const key of ["fontSize", "letterSpacing"] as const) {
          const value = token[key];
          if (
            value !== undefined &&
            value !== 0 &&
            value !== "0" &&
            (typeof value !== "string" || !DIMENSION.test(value))
          ) {
            add(
              "error",
              "frontmatter.dimension",
              `typography.${name}.${key}`,
              `${key} must be 0 or a dimension such as "16px" or "0.02em".`,
            );
          }
        }
        if (
          token.fontWeight !== undefined &&
          (typeof token.fontWeight !== "number" || !Number.isFinite(token.fontWeight))
        ) {
          if (typeof token.fontWeight === "string" && /^[1-9]\d{2}$/u.test(token.fontWeight)) {
            add(
              "warning",
              "frontmatter.font-weight-string",
              `typography.${name}.fontWeight`,
              'fontWeight "700" is read as 700; write it as a number.',
            );
          } else
            add(
              "error",
              "frontmatter.font-weight",
              `typography.${name}.fontWeight`,
              "fontWeight must be a number such as 600.",
            );
        }
        if (
          token.lineHeight !== undefined &&
          typeof token.lineHeight !== "number" &&
          (typeof token.lineHeight !== "string" || !DIMENSION.test(token.lineHeight))
        ) {
          add(
            "error",
            "frontmatter.dimension",
            `typography.${name}.lineHeight`,
            "lineHeight must be a number or a dimension.",
          );
        }
      }
    }
  }
  for (const group of ["rounded", "spacing"] as const) {
    if (!(group in map)) continue;
    const value = map[group];
    if (!isMap(value)) {
      add(
        "error",
        `frontmatter.${group}-shape`,
        group,
        `${group} must be a map of names to dimensions.`,
      );
      continue;
    }
    for (const [name, entry] of Object.entries(value)) {
      const numberOk = group === "spacing" && typeof entry === "number";
      if (
        !numberOk &&
        entry !== 0 &&
        entry !== "0" &&
        (typeof entry !== "string" || !DIMENSION.test(entry))
      ) {
        add(
          "error",
          "frontmatter.dimension",
          `${group}.${name}`,
          `${group} token "${name}" must be 0 or a dimension such as "8px".`,
        );
      }
    }
  }
  if ("components" in map) {
    if (!isMap(map.components))
      add(
        "error",
        "frontmatter.components-shape",
        "components",
        "components must be a map of component names to property maps.",
      );
    else {
      for (const [name, component] of Object.entries(map.components)) {
        if (!isMap(component)) {
          add(
            "error",
            "frontmatter.component-token",
            `components.${name}`,
            `Component "${name}" must be a map such as { backgroundColor: "#ffffff" }.`,
          );
          continue;
        }
        for (const [property, value] of Object.entries(component)) {
          if (typeof value !== "string")
            add(
              "error",
              "frontmatter.component-value",
              `components.${name}.${property}`,
              "Component property values must be strings.",
            );
          else if (!COMPONENT_KEYS.has(property))
            add(
              "warning",
              "frontmatter.component-extension",
              `components.${name}.${property}`,
              `Component property "${property}" is not portable; portable properties are ${[...COMPONENT_KEYS].join(", ")}.`,
            );
        }
      }
    }
  }
}

function splitFrontmatter(
  text: string,
): { yaml: string; body: string; bodyLine: number } | { error: string } | null {
  if (!text.startsWith("---\n") && text !== "---") return null;
  const end = text.indexOf("\n---", 4);
  if (end < 0) return { error: "Frontmatter opens with --- but never closes." };
  const after = text[end + 4] === "\n" ? end + 5 : end + 4;
  const yaml = text.slice(4, end);
  if (yaml.length > FRONTMATTER_MAX_CHARS) return { error: "Frontmatter is larger than 64 KiB." };
  const bodyLine = text.slice(0, after).split("\n").length;
  return { yaml, body: text.slice(after), bodyLine };
}

interface Heading {
  level: number;
  text: string;
  line: number;
  /** Non-blank content lines until the next heading of the same or higher level. */
  contentLines: number;
}

function readHeadings(body: string, firstLine: number): Heading[] {
  const headings: Heading[] = [];
  const lines = body.split("\n");
  let fence = "";
  lines.forEach((line, index) => {
    const marker = /^\s*(```+|~~~+)/u.exec(line);
    if (marker) {
      fence = fence ? (marker[1].startsWith(fence[0]) ? "" : fence) : marker[1];
      return;
    }
    if (fence) return;
    const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/u.exec(line);
    if (match)
      headings.push({
        level: match[1].length,
        text: match[2].trim(),
        line: firstLine + index,
        contentLines: 0,
      });
  });
  headings.forEach((heading, index) => {
    const start = heading.line - firstLine + 1;
    let end = lines.length;
    for (let next = index + 1; next < headings.length; next += 1) {
      if (headings[next].level <= heading.level) {
        end = headings[next].line - firstLine;
        break;
      }
    }
    heading.contentLines = lines
      .slice(start, end)
      .filter((line) => line.trim() !== "" && !/^#{1,6}\s/u.test(line)).length;
  });
  return headings;
}

function countColorValues(text: string): number {
  const patterns = [
    /#[0-9a-f]{3,8}\b/giu,
    /\brgba?\(\s*\d/giu,
    /\bhsla?\(\s*\d/giu,
    /\boklch\(\s*\d/giu,
  ];
  return patterns.reduce((sum, pattern) => sum + (text.match(pattern)?.length ?? 0), 0);
}

/** Validate a DESIGN.md. Pure and bounded; never throws. */
export function validateDesignMd(raw: string): DesignMdValidation {
  const findings: DesignMdFinding[] = [];
  const text = raw.replace(/^﻿/u, "").replace(/\r\n?/gu, "\n");
  const bytes = new TextEncoder().encode(text).length;
  const lineCount = text === "" ? 0 : text.split("\n").length;
  const summary: DesignMdSummary = {
    bytes,
    lines: lineCount,
    hasFrontmatter: false,
    title: null,
    sections: [],
    colorValues: 0,
    errors: 0,
    warnings: 0,
    infos: 0,
  };

  const finish = (): DesignMdValidation => {
    const order = { error: 0, warning: 1, info: 2 } as const;
    findings.sort((a, b) => order[a.severity] - order[b.severity] || (a.line ?? 0) - (b.line ?? 0));
    const kept = findings.slice(0, MAX_FINDINGS);
    summary.errors = findings.filter((item) => item.severity === "error").length;
    summary.warnings = findings.filter((item) => item.severity === "warning").length;
    summary.infos = findings.filter((item) => item.severity === "info").length;
    return { ok: summary.errors === 0, findings: kept, summary };
  };

  if (text.length > DESIGN_MD_MAX_CHARS) {
    findings.push(
      finding(
        "error",
        "document.too-large",
        "document",
        `DESIGN.md is limited to ${DESIGN_MD_MAX_CHARS} characters; this one has ${text.length}.`,
      ),
    );
    return finish();
  }
  if (text.trim() === "") {
    findings.push(
      finding(
        "error",
        "document.empty",
        "document",
        "DESIGN.md is empty. Add the visual theme, colours, typography, layout, components and rules agents should follow.",
      ),
    );
    return finish();
  }

  let body = text;
  let bodyLine = 1;
  const frontmatter = splitFrontmatter(text);
  if (frontmatter && "error" in frontmatter) {
    findings.push(
      finding("error", "frontmatter.unterminated", "frontmatter", frontmatter.error, 1),
    );
  } else if (frontmatter) {
    summary.hasFrontmatter = true;
    body = frontmatter.body;
    bodyLine = frontmatter.bodyLine;
    const parsed = parseFrontmatterYaml(frontmatter.yaml);
    for (const problem of parsed.problems) {
      findings.push(
        finding(
          "warning",
          "frontmatter.unreadable",
          "frontmatter",
          problem.message,
          problem.line + 1,
        ),
      );
    }
    const lineOf = (key: string): number | undefined => {
      const index = frontmatter.yaml.split("\n").findIndex((line) => line.startsWith(`${key}:`));
      return index < 0 ? undefined : index + 2;
    };
    validateFrontmatter(parsed.value, findings, lineOf);
  }

  const headings = readHeadings(body, bodyLine);
  const h1 = headings.find((heading) => heading.level === 1);
  const sections = headings.filter((heading) => heading.level === 2);
  summary.title = h1?.text ?? null;
  summary.sections = sections.map((heading) => heading.text);
  summary.colorValues = countColorValues(text);

  if (body.trim() === "") {
    findings.push(
      finding(
        "warning",
        "document.no-body",
        "document",
        "There is no prose after the frontmatter. Describe intent, usage and anti-patterns in sections.",
      ),
    );
  } else {
    if (!h1 && !summary.hasFrontmatter) {
      findings.push(
        finding(
          "warning",
          "title.missing",
          "document",
          "Start with a `# Title` heading that names the design system.",
          bodyLine,
        ),
      );
    }
    if (sections.length === 0) {
      findings.push(
        finding(
          "error",
          "sections.none",
          "document",
          "No `##` sections. Agents follow sections; add at least seven covering theme, colour, typography, layout, components, motion and rules.",
        ),
      );
    } else if (sections.length < 7) {
      findings.push(
        finding(
          "warning",
          "sections.few",
          "document",
          `Only ${sections.length} \`##\` section${sections.length === 1 ? "" : "s"}; Complete design packages carry at least seven substantive ones.`,
        ),
      );
    }
    const seen = new Map<string, number>();
    for (const section of sections) {
      const key = section.text.toLowerCase();
      if (seen.has(key)) {
        findings.push(
          finding(
            "warning",
            "section.duplicate",
            `section.${section.text}`,
            `Section "${section.text}" appears twice (first on line ${seen.get(key)}).`,
            section.line,
          ),
        );
      } else seen.set(key, section.line);
      if (section.contentLines === 0) {
        findings.push(
          finding(
            "warning",
            "section.empty",
            `section.${section.text}`,
            `Section "${section.text}" has no content. Remove it or write the decision it should record.`,
            section.line,
          ),
        );
      }
    }
    for (let index = 1; index < headings.length; index += 1) {
      if (headings[index].level > headings[index - 1].level + 1) {
        findings.push(
          finding(
            "info",
            "heading.skip",
            `section.${headings[index].text}`,
            `Heading level jumps from H${headings[index - 1].level} to H${headings[index].level}.`,
            headings[index].line,
          ),
        );
      }
    }
    const headingText = headings.map((heading) => heading.text).join("\n");
    if (sections.length > 0) {
      for (const topic of TOPICS) {
        if (
          !topic.heading.test(headingText) &&
          !(summary.hasFrontmatter && topic.id === "color" && /^colors:/mu.test(text))
        ) {
          findings.push(
            finding(
              "info",
              "topic.missing",
              `topic.${topic.id}`,
              `No heading covers ${topic.label}.`,
            ),
          );
        }
      }
    }
  }

  if (summary.colorValues === 0) {
    findings.push(
      finding(
        "warning",
        "colors.none",
        "document",
        "No colour values (hex, rgb, hsl or oklch) found. Agents cannot reuse a palette that is only described in words.",
      ),
    );
  }
  text.split("\n").forEach((line, index) => {
    if (/<\s*(script|iframe|object|embed)\b/iu.test(line) || /\bjavascript\s*:/iu.test(line)) {
      findings.push(
        finding(
          "error",
          "content.active",
          "document",
          "DESIGN.md is read by agents as instructions. Remove script, iframe, object, embed and javascript: content.",
          index + 1,
        ),
      );
    } else if (/\b(?:TODO|TBD|FIXME)\b|lorem ipsum/iu.test(line)) {
      findings.push(
        finding(
          "warning",
          "content.placeholder",
          "document",
          "Placeholder text found. Replace it with the decision or remove the line.",
          index + 1,
        ),
      );
    }
  });

  return finish();
}
