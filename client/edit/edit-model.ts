import {
  attributeValueProblem,
  styleValueProblem,
  type DirectEdit,
} from "../../shared/direct-edit";
import type { EditTarget } from "./edit-target";

/** The values the Edit panel shows, all as the text a person would type. */
export interface EditForm {
  /** Null when the element has no editable text. */
  text: string | null;
  color: string;
  background: string;
  fontSize: string;
  fontWeight: string;
  textAlign: string;
  padding: string;
  margin: string;
  radius: string;
  opacity: string;
  attrs: Record<string, string>;
}

export type EditField = Exclude<keyof EditForm, "text" | "attrs">;

/** Style fields in the order the panel lists them, with the property each one sets. */
export const STYLE_FIELDS: ReadonlyArray<{ field: EditField; property: string }> = [
  { field: "color", property: "color" },
  { field: "background", property: "background-color" },
  { field: "fontSize", property: "font-size" },
  { field: "fontWeight", property: "font-weight" },
  { field: "textAlign", property: "text-align" },
  { field: "padding", property: "padding" },
  { field: "margin", property: "margin" },
  { field: "radius", property: "border-radius" },
  { field: "opacity", property: "opacity" },
];

/** Which attributes the panel offers for an element. */
export function attributesFor(tag: string): readonly string[] {
  switch (tag) {
    case "img":
      return ["alt", "title"];
    case "a":
      return ["href", "title"];
    case "input":
    case "textarea":
      return ["placeholder", "aria-label"];
    case "button":
      return ["aria-label", "title"];
    default:
      return ["title"];
  }
}

const toHex = (value: number): string =>
  Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, "0");

/** `rgb(17, 24, 39)` to `#111827`; transparent stays a word; other colours pass through. */
export function colorToText(computed: string | undefined): string {
  if (!computed) return "";
  const match =
    /^rgba?\(\s*(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/u.exec(
      computed.trim(),
    );
  if (!match) return computed.trim();
  const alpha =
    match[4] === undefined
      ? 1
      : match[4].endsWith("%")
        ? Number.parseFloat(match[4]) / 100
        : Number(match[4]);
  if (alpha === 0) return "transparent";
  if (alpha < 1) return computed.trim();
  return `#${toHex(Number(match[1]))}${toHex(Number(match[2]))}${toHex(Number(match[3]))}`;
}

/** Four computed sides to the shortest shorthand (`12px`, `8px 16px`, `1px 2px 3px 4px`). */
export function sidesToText(top = "", right = "", bottom = "", left = ""): string {
  if (!top && !right && !bottom && !left) return "";
  if (top === right && top === bottom && top === left) return top;
  if (top === bottom && right === left) return `${top} ${right}`;
  if (right === left) return `${top} ${right} ${bottom}`;
  return `${top} ${right} ${bottom} ${left}`;
}

function weightText(value: string | undefined): string {
  if (!value) return "";
  if (value === "normal") return "400";
  if (value === "bold") return "700";
  return value;
}

function alignText(value: string | undefined): string {
  if (!value || value === "start") return "left";
  if (value === "end") return "right";
  return value;
}

/** What the panel starts from after a pick. */
export function formFromTarget(target: EditTarget): EditForm {
  const s = target.styles;
  const attrs: Record<string, string> = {};
  for (const name of attributesFor(target.tag)) attrs[name] = target.attrs[name] ?? "";
  return {
    text: target.text,
    color: colorToText(s.color),
    background: colorToText(s["background-color"]),
    fontSize: s["font-size"] ?? "",
    fontWeight: weightText(s["font-weight"]),
    textAlign: alignText(s["text-align"]),
    padding: sidesToText(
      s["padding-top"],
      s["padding-right"],
      s["padding-bottom"],
      s["padding-left"],
    ),
    margin: sidesToText(s["margin-top"], s["margin-right"], s["margin-bottom"], s["margin-left"]),
    radius: s["border-top-left-radius"] ?? "",
    opacity: s.opacity ?? "",
    attrs,
  };
}

/** The fields whose value differs from the starting form. */
export function changedFields(start: EditForm, now: EditForm): string[] {
  const changed: string[] = [];
  if (start.text !== null && now.text !== null && start.text !== now.text) changed.push("text");
  for (const { field } of STYLE_FIELDS) if (start[field] !== now[field]) changed.push(field);
  for (const name of Object.keys(now.attrs)) {
    if ((start.attrs[name] ?? "") !== now.attrs[name]) changed.push(`attr:${name}`);
  }
  return changed;
}

/** Problems with the changed fields, keyed like changedFields, using the same rules the host applies. */
export function formProblems(start: EditForm, now: EditForm): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const { field, property } of STYLE_FIELDS) {
    if (start[field] === now[field] || now[field].trim() === "") continue;
    const problem = styleValueProblem(property, now[field]);
    if (problem) problems[field] = problem;
  }
  for (const name of Object.keys(now.attrs)) {
    const value = now.attrs[name]!;
    if ((start.attrs[name] ?? "") === value || value === "") continue;
    const problem = attributeValueProblem(name, value);
    if (problem) problems[`attr:${name}`] = problem;
  }
  return problems;
}

/** The edit batch for the changes between `start` and `now`. Empty when nothing changed. */
export function buildEdits(target: EditTarget, start: EditForm, now: EditForm): DirectEdit[] {
  const edits: DirectEdit[] = [];
  const { selector, tag } = target;
  if (start.text !== null && now.text !== null && start.text !== now.text) {
    edits.push({ op: "text", selector, tag, from: start.text, text: now.text });
  }
  const set: Record<string, string> = {};
  const remove: string[] = [];
  for (const { field, property } of STYLE_FIELDS) {
    if (start[field] === now[field]) continue;
    const value = now[field].trim();
    if (value) set[property] = value;
    else remove.push(property);
  }
  if (Object.keys(set).length > 0 || remove.length > 0) {
    edits.push({
      op: "style",
      selector,
      tag,
      ...(Object.keys(set).length > 0 ? { set } : {}),
      ...(remove.length > 0 ? { remove } : {}),
    });
  }
  for (const name of Object.keys(now.attrs)) {
    const value = now.attrs[name]!;
    if ((start.attrs[name] ?? "") === value) continue;
    edits.push({ op: "attribute", selector, tag, name, value: value === "" ? null : value });
  }
  return edits;
}

export function removeEdit(target: EditTarget): DirectEdit {
  return { op: "remove", selector: target.selector, tag: target.tag };
}

/** A short label for the picked element, for the panel header. */
export function describeTarget(target: EditTarget): string {
  const snippet = (target.text ?? "").replace(/\s+/gu, " ").trim().slice(0, 40);
  return snippet ? `<${target.tag}> “${snippet}”` : `<${target.tag}>`;
}
