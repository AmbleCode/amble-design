import { describe, expect, test } from "vitest";
import {
  mergeTweakValues,
  parseTweaks,
  replaceTweakValues,
  tweakCssName,
  tweakLabel,
  tweakValueError,
  type TweakParse,
} from "./tweaks";

const SCHEMA = `<script>
const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "accentColor": "#2563eb",
  "radius": 12,
  "compact": false,
  "layout": "grid",
  "headline": "Hello"
}/*EDITMODE-END*/;
const TWEAK_SCHEMA = /*TWEAK-SCHEMA-BEGIN*/{
  "radius": { "kind": "number", "min": 0, "max": 32, "step": 2, "unit": "px" },
  "layout": { "kind": "enum", "options": ["grid", "list"] },
  "accentColor": { "kind": "color", "label": "Accent" }
}/*TWEAK-SCHEMA-END*/;
</script><h1>x</h1>`;

function ok(html: string): Extract<TweakParse, { status: "ok" }> {
  const parsed = parseTweaks(html);
  if (parsed.status !== "ok") throw new Error(`expected ok, got ${JSON.stringify(parsed)}`);
  return parsed;
}

describe("parseTweaks", () => {
  test("reads values, schema entries and inferred controls", () => {
    const parsed = ok(SCHEMA);
    expect(parsed.values).toEqual({
      accentColor: "#2563eb",
      radius: 12,
      compact: false,
      layout: "grid",
      headline: "Hello",
    });
    const byKey = Object.fromEntries(parsed.controls.map((control) => [control.key, control]));
    expect(byKey.accentColor).toMatchObject({ kind: "color", label: "Accent" });
    expect(byKey.radius).toMatchObject({ kind: "number", min: 0, max: 32, step: 2, unit: "px" });
    expect(byKey.layout).toMatchObject({ kind: "enum", options: ["grid", "list"] });
    expect(byKey.compact).toMatchObject({ kind: "boolean", label: "Compact" });
    expect(byKey.headline).toMatchObject({ kind: "string", label: "Headline" });
  });

  test("a design without markers has no tweaks", () => {
    expect(parseTweaks("<p>plain</p>")).toEqual({ status: "none" });
    expect(parseTweaks("/*EDITMODE-BEGIN*/{}")).toEqual({ status: "none" });
  });

  test("infers a colour only from hex or colour functions, never from words", () => {
    const parsed = ok(
      '/*EDITMODE-BEGIN*/{"a":"#fff","b":"left","c":"rgb(1, 2, 3)"}/*EDITMODE-END*/',
    );
    expect(parsed.controls.map((control) => control.kind)).toEqual(["color", "string", "color"]);
  });

  test("tolerates whitespace inside the marker comments", () => {
    const parsed = ok('/* EDITMODE-BEGIN */ {"a": 1} /* EDITMODE-END */');
    expect(parsed.values).toEqual({ a: 1 });
  });

  test.each([
    ["not json", "/*EDITMODE-BEGIN*/{a:1}/*EDITMODE-END*/"],
    ["an array", "/*EDITMODE-BEGIN*/[1]/*EDITMODE-END*/"],
    ["a nested value", '/*EDITMODE-BEGIN*/{"a":{"b":1}}/*EDITMODE-END*/'],
    ["a null value", '/*EDITMODE-BEGIN*/{"a":null}/*EDITMODE-END*/'],
    ["a bad key", '/*EDITMODE-BEGIN*/{"a-b":1}/*EDITMODE-END*/'],
    ["a comment marker in a string", '/*EDITMODE-BEGIN*/{"a":"x*/y"}/*EDITMODE-END*/'],
    ["a control character", '/*EDITMODE-BEGIN*/{"a":"x\\u0001"}/*EDITMODE-END*/'],
    ["an over-long string", `/*EDITMODE-BEGIN*/{"a":"${"x".repeat(401)}"}/*EDITMODE-END*/`],
  ])("reports %s as invalid without throwing", (_name, html) => {
    expect(parseTweaks(html).status).toBe("invalid");
  });

  test("rejects more than 64 keys", () => {
    const body = JSON.stringify(
      Object.fromEntries(Array.from({ length: 65 }, (_, index) => [`k${index}`, index])),
    );
    expect(parseTweaks(`/*EDITMODE-BEGIN*/${body}/*EDITMODE-END*/`).status).toBe("invalid");
  });

  test("rejects a bad schema entry", () => {
    const range = `/*EDITMODE-BEGIN*/{"a":1}/*EDITMODE-END*/
/*TWEAK-SCHEMA-BEGIN*/{"a":{"kind":"number","min":5,"max":1}}/*TWEAK-SCHEMA-END*/`;
    expect(parseTweaks(range).status).toBe("invalid");
    const kind = `/*EDITMODE-BEGIN*/{"a":1}/*EDITMODE-END*//*TWEAK-SCHEMA-BEGIN*/{"a":{"kind":"x"}}/*TWEAK-SCHEMA-END*/`;
    expect(parseTweaks(kind).status).toBe("invalid");
  });

  test("ignores a schema entry whose kind does not fit the stored value", () => {
    const html = `/*EDITMODE-BEGIN*/{"a":"text"}/*EDITMODE-END*/
/*TWEAK-SCHEMA-BEGIN*/{"a":{"kind":"number"}}/*TWEAK-SCHEMA-END*/`;
    expect(ok(html).controls[0].kind).toBe("string");
  });
});

describe("mergeTweakValues and replaceTweakValues", () => {
  test("merges only declared keys and writes them back", () => {
    const parsed = ok(SCHEMA);
    const merged = mergeTweakValues(parsed, { radius: 20, accentColor: "#ff0000" });
    expect(merged).toEqual({
      ok: true,
      values: { ...parsed.values, radius: 20, accentColor: "#ff0000" },
    });
    if (!merged.ok) return;
    const html = replaceTweakValues(SCHEMA, merged.values)!;
    const again = ok(html);
    expect(again.values.radius).toBe(20);
    expect(again.values.accentColor).toBe("#ff0000");
    // Everything after the marker block is untouched, including the schema block.
    expect(html.slice(html.indexOf("/*EDITMODE-END*/"))).toBe(
      SCHEMA.slice(SCHEMA.indexOf("/*EDITMODE-END*/")),
    );
  });

  test.each([
    ["an unknown key", { nope: 1 }],
    ["a number above its maximum", { radius: 99 }],
    ["a number below its minimum", { radius: -1 }],
    ["a string for a number", { radius: "12" }],
    ["a value outside the enum", { layout: "carousel" }],
    ["a non-colour for a colour", { accentColor: "url(javascript:alert(1))" }],
    ["a number for a boolean", { compact: 1 }],
    ["an over-long string", { headline: "x".repeat(401) }],
    ["a comment close in a string", { headline: "a*/b" }],
    ["nothing", {}],
  ])("refuses %s", (_name, patch) => {
    expect(mergeTweakValues(ok(SCHEMA), patch).ok).toBe(false);
  });

  test("a value can never close the script element or the marker comment", () => {
    const hostile = "</script><script>alert(1)</script>";
    const html = replaceTweakValues(
      `<script>x = /*EDITMODE-BEGIN*/{"s":"a"}/*EDITMODE-END*/;</script>`,
      { s: hostile },
    )!;
    expect(html.match(/<\/script>/gu)).toHaveLength(1);
    expect(html).toContain("\\u003c/script>");
    expect(ok(html).values.s).toBe(hostile);
  });

  test("keeps single-line style for single-line blocks and pretty style otherwise", () => {
    expect(replaceTweakValues('/*EDITMODE-BEGIN*/{"a":1}/*EDITMODE-END*/', { a: 2 })).toBe(
      '/*EDITMODE-BEGIN*/{"a":2}/*EDITMODE-END*/',
    );
    expect(replaceTweakValues('/*EDITMODE-BEGIN*/{\n  "a": 1\n}/*EDITMODE-END*/', { a: 2 })).toBe(
      '/*EDITMODE-BEGIN*/{\n  "a": 2\n}/*EDITMODE-END*/',
    );
    expect(replaceTweakValues("<p/>", { a: 1 })).toBeNull();
  });

  test("tweakValueError describes a bad value", () => {
    const radius = ok(SCHEMA).controls.find((control) => control.key === "radius")!;
    expect(tweakValueError(radius, 4)).toBeNull();
    expect(tweakValueError(radius, Number.NaN)).toContain("number");
  });
});

describe("naming", () => {
  test("labels and CSS names", () => {
    expect(tweakLabel("accentColor")).toBe("Accent color");
    expect(tweakLabel("corner_radius")).toBe("Corner radius");
    expect(tweakCssName("accentColor")).toBe("--tweak-accent-color");
    expect(tweakCssName("corner_radius")).toBe("--tweak-corner-radius");
    expect(tweakCssName("h1Size")).toBe("--tweak-h1-size");
  });
});
