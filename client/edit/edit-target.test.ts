import { describe, expect, test } from "vitest";
import { COMMENT_MAX_COORDINATE, COMMENT_MAX_SELECTOR } from "../../shared/comments";
import { DIRECT_EDIT_MAX_TEXT, EDITABLE_ATTRIBUTES } from "../../shared/direct-edit";
import { EDIT_STYLE_KEYS, parseEditTarget } from "./edit-target";

const valid = () => ({
  selector: "body > main > h1",
  tag: "h1",
  text: "Hello",
  styles: { color: "rgb(0, 0, 0)", "font-size": "32px" },
  attrs: { title: "Heading" },
  rect: { left: 1, top: 2, width: 300, height: 40 },
});

describe("parseEditTarget", () => {
  test("accepts a well-formed report and returns exactly its fields", () => {
    expect(parseEditTarget(valid())).toEqual(valid());
  });

  test("accepts null text, empty maps and a zero-size rect", () => {
    const parsed = parseEditTarget({
      ...valid(),
      text: null,
      styles: {},
      attrs: {},
      rect: { left: 0, top: 0, width: 0, height: 0 },
    });
    expect(parsed).toMatchObject({ text: null, styles: {}, attrs: {} });
  });

  test("selector limits: empty, too long, and the exact maximum", () => {
    expect(parseEditTarget({ ...valid(), selector: "" })).toBeNull();
    expect(parseEditTarget({ ...valid(), selector: 5 })).toBeNull();
    expect(parseEditTarget({ ...valid(), selector: "a".repeat(COMMENT_MAX_SELECTOR + 1) })).toBeNull();
    expect(
      parseEditTarget({ ...valid(), selector: "a".repeat(COMMENT_MAX_SELECTOR) }),
    ).not.toBeNull();
  });

  test("tag must be a lowercase element name of at most 40 characters", () => {
    for (const tag of ["H1", "1h", "", "a b", "x".repeat(41), 7, null]) {
      expect(parseEditTarget({ ...valid(), tag }), String(tag)).toBeNull();
    }
    expect(parseEditTarget({ ...valid(), tag: "my-element" })).not.toBeNull();
    expect(parseEditTarget({ ...valid(), tag: "x".repeat(40) })).not.toBeNull();
  });

  test("text must be null or a string within the direct edit limit", () => {
    expect(parseEditTarget({ ...valid(), text: undefined })).toBeNull();
    expect(parseEditTarget({ ...valid(), text: 3 })).toBeNull();
    expect(parseEditTarget({ ...valid(), text: "t".repeat(DIRECT_EDIT_MAX_TEXT + 1) })).toBeNull();
    expect(parseEditTarget({ ...valid(), text: "t".repeat(DIRECT_EDIT_MAX_TEXT) })).not.toBeNull();
    expect(parseEditTarget({ ...valid(), text: "" })).toMatchObject({ text: "" });
  });

  test("style and attribute maps drop unknown keys and reject non-string or long values", () => {
    const parsed = parseEditTarget({
      ...valid(),
      styles: { color: "red", position: "fixed", "z-index": "9" },
      attrs: { title: "ok", onclick: "alert(1)", style: "x" },
    });
    expect(parsed?.styles).toEqual({ color: "red" });
    expect(parsed?.attrs).toEqual({ title: "ok" });
    expect(parseEditTarget({ ...valid(), styles: { color: 12 } })).toBeNull();
    expect(parseEditTarget({ ...valid(), styles: { color: "c".repeat(121) } })).toBeNull();
    expect(parseEditTarget({ ...valid(), styles: { color: "c".repeat(120) } })).not.toBeNull();
    expect(parseEditTarget({ ...valid(), attrs: { href: "h".repeat(501) } })).toBeNull();
    expect(parseEditTarget({ ...valid(), attrs: { href: "h".repeat(500) } })).not.toBeNull();
    expect(parseEditTarget({ ...valid(), styles: null })).toBeNull();
    expect(parseEditTarget({ ...valid(), styles: [] })).toBeNull();
    expect(parseEditTarget({ ...valid(), attrs: "x" })).toBeNull();
  });

  test("every declared style key and editable attribute survives", () => {
    const styles = Object.fromEntries(EDIT_STYLE_KEYS.map((key) => [key, "1"]));
    const attrs = Object.fromEntries(EDITABLE_ATTRIBUTES.map((key) => [key, "v"]));
    const parsed = parseEditTarget({ ...valid(), styles, attrs });
    expect(Object.keys(parsed?.styles ?? {})).toEqual([...EDIT_STYLE_KEYS]);
    expect(Object.keys(parsed?.attrs ?? {})).toEqual([...EDITABLE_ATTRIBUTES]);
  });

  test("the rect needs finite, bounded numbers and no negative size", () => {
    const rect = (extra: Record<string, unknown>) => ({ ...valid().rect, ...extra });
    for (const bad of [
      rect({ left: Number.NaN }),
      rect({ top: Number.POSITIVE_INFINITY }),
      rect({ width: -1 }),
      rect({ height: -0.5 }),
      rect({ left: COMMENT_MAX_COORDINATE + 1 }),
      rect({ top: "3" }),
      rect({ width: undefined }),
      null,
      "box",
    ]) {
      expect(parseEditTarget({ ...valid(), rect: bad })).toBeNull();
    }
    expect(
      parseEditTarget({ ...valid(), rect: rect({ left: -COMMENT_MAX_COORDINATE }) }),
    ).not.toBeNull();
  });
});
