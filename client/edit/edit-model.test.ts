import { describe, expect, test } from "vitest";
import { applyDirectEdits } from "../../shared/direct-edit";
import {
  attributesFor,
  buildEdits,
  changedFields,
  colorToText,
  describeTarget,
  formFromTarget,
  formProblems,
  sidesToText,
} from "./edit-model";
import type { EditTarget } from "./edit-target";

const target: EditTarget = {
  selector: "body > h1",
  tag: "h1",
  text: "Hello",
  styles: {
    color: "rgb(17, 24, 39)",
    "background-color": "rgba(0, 0, 0, 0)",
    "font-size": "34px",
    "font-weight": "700",
    "text-align": "start",
    "padding-top": "8px",
    "padding-right": "16px",
    "padding-bottom": "8px",
    "padding-left": "16px",
    "margin-top": "0px",
    "margin-right": "0px",
    "margin-bottom": "12px",
    "margin-left": "0px",
    "border-top-left-radius": "4px",
    opacity: "1",
  },
  attrs: { title: "Hi" },
  rect: { left: 0, top: 0, width: 10, height: 10 },
};

describe("edit form", () => {
  test("starts from the computed values in the form a person would type", () => {
    expect(formFromTarget(target)).toEqual({
      text: "Hello",
      color: "#111827",
      background: "transparent",
      fontSize: "34px",
      fontWeight: "700",
      textAlign: "left",
      padding: "8px 16px",
      margin: "0px 0px 12px",
      radius: "4px",
      opacity: "1",
      attrs: { title: "Hi" },
    });
  });

  test("colour and side conversions", () => {
    expect(colorToText("rgb(255, 0, 128)")).toBe("#ff0080");
    expect(colorToText("rgba(255, 0, 0, 0.5)")).toBe("rgba(255, 0, 0, 0.5)");
    expect(colorToText("rgba(1, 2, 3, 0)")).toBe("transparent");
    expect(colorToText("rgb(1 2 3 / 100%)")).toBe("#010203");
    expect(colorToText(undefined)).toBe("");
    expect(sidesToText("1px", "1px", "1px", "1px")).toBe("1px");
    expect(sidesToText("1px", "2px", "3px", "4px")).toBe("1px 2px 3px 4px");
    expect(sidesToText()).toBe("");
  });

  test("offers attributes that fit the element", () => {
    expect(attributesFor("img")).toEqual(["alt", "title"]);
    expect(attributesFor("a")).toContain("href");
    expect(attributesFor("section")).toEqual(["title"]);
  });

  test("nothing changed means no edits", () => {
    const start = formFromTarget(target);
    expect(changedFields(start, start)).toEqual([]);
    expect(buildEdits(target, start, { ...start })).toEqual([]);
  });

  test("only changed fields become edits, and they apply to real source", () => {
    const start = formFromTarget(target);
    const now = {
      ...start,
      text: "Hello, world",
      color: "#ff0000",
      padding: "",
      attrs: { title: "Greeting" },
    };
    expect(changedFields(start, now)).toEqual(["text", "color", "padding", "attr:title"]);
    const edits = buildEdits(target, start, now);
    expect(edits).toEqual([
      { op: "text", selector: "body > h1", tag: "h1", from: "Hello", text: "Hello, world" },
      {
        op: "style",
        selector: "body > h1",
        tag: "h1",
        set: { color: "#ff0000" },
        remove: ["padding"],
      },
      { op: "attribute", selector: "body > h1", tag: "h1", name: "title", value: "Greeting" },
    ]);
    const result = applyDirectEdits(
      '<body><h1 style="padding: 4px" title="Hi">Hello</h1></body>',
      edits,
    );
    expect(result.html).toBe(
      '<body><h1 style="color: #ff0000" title="Greeting">Hello, world</h1></body>',
    );
  });

  test("an emptied attribute removes it", () => {
    const start = formFromTarget(target);
    expect(buildEdits(target, start, { ...start, attrs: { title: "" } })).toEqual([
      { op: "attribute", selector: "body > h1", tag: "h1", name: "title", value: null },
    ]);
  });

  test("an element without editable text never produces a text edit", () => {
    const wrapper = { ...target, text: null };
    const start = formFromTarget(wrapper);
    expect(buildEdits(wrapper, start, { ...start, text: "x" })).toEqual([]);
  });

  test("problems use the host's rules for the changed fields only", () => {
    const start = formFromTarget(target);
    expect(
      formProblems(start, { ...start, color: "red; x", fontSize: "big", opacity: "3" }),
    ).toEqual({
      color: expect.stringContaining("characters that are not allowed"),
      fontSize: expect.stringContaining("not a length"),
      opacity: expect.stringContaining("0 to 1"),
    });
    expect(formProblems(start, start)).toEqual({});
    expect(formProblems(start, { ...start, attrs: { title: "x".repeat(600) } })).toHaveProperty(
      "attr:title",
    );
    expect(formProblems(start, { ...start, color: "" })).toEqual({});
  });

  test("describes the target", () => {
    expect(describeTarget(target)).toBe("<h1> “Hello”");
    expect(describeTarget({ ...target, text: null })).toBe("<h1>");
  });
});
