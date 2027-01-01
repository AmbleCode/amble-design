/**
 * Inherited from Open CoDesign (OpenCoworkAI/open-codesign):
 * packages/shared/src/editmode.test.ts and packages/shared/src/tweak-source.test.ts at commit
 * 88aaf2aac5741b3b2da0d27fce79a6baa46dde15. Copyright (c) 2026 OpenCoworkAI Contributors.
 * MIT License; full text in ../LICENSE-open-codesign. See docs/test-inheritance.md.
 *
 * Adapted: Amble re-derived the EDITMODE / TWEAK-SCHEMA concept as `parseTweaks`,
 * `replaceTweakValues` and `mergeTweakValues` in ./tweaks (it reports a status instead of
 * throwing, and has no legacy-object normaliser). Each case below keeps the upstream input and
 * asserts the same outcome in Amble's API. Cases that Amble defines differently are not copied;
 * docs/test-inheritance.md lists them.
 */
import { describe, expect, it } from "vitest";
import { parseTweaks, replaceTweakValues } from "./tweaks";

function ok(source: string) {
  const parsed = parseTweaks(source);
  if (parsed.status !== "ok") throw new Error(`expected ok, got ${JSON.stringify(parsed)}`);
  return parsed;
}

describe("EDITMODE block (upstream parseEditmodeBlock)", () => {
  it("extracts a JSON object between markers", () => {
    const src = `const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{"accent":"#CC785C","weight":500}/*EDITMODE-END*/;`;
    expect(ok(src).values).toEqual({ accent: "#CC785C", weight: 500 });
  });

  it("rejects non-primitive token values", () => {
    const src = `/*EDITMODE-BEGIN*/\n{\n  "a": true,\n  "b": [1,2]\n}\n/*EDITMODE-END*/`;
    expect(parseTweaks(src)).toMatchObject({
      status: "invalid",
      reason: expect.stringContaining('"b" must be a string, number or boolean'),
    });
  });

  it("reports no tweaks when no marker is present", () => {
    expect(parseTweaks("const x = 1;")).toEqual({ status: "none" });
  });

  it("reports invalid JSON inside a marked block", () => {
    expect(parseTweaks("/*EDITMODE-BEGIN*/{\"a\":}/*EDITMODE-END*/")).toMatchObject({
      status: "invalid",
      reason: expect.stringContaining("not valid JSON"),
    });
  });

  it("reports a marked block that is not a JSON object", () => {
    expect(parseTweaks("/*EDITMODE-BEGIN*/[1,2,3]/*EDITMODE-END*/")).toMatchObject({
      status: "invalid",
      reason: expect.stringContaining("one JSON object"),
    });
  });

  it("treats an empty inner as empty tokens", () => {
    expect(ok("/*EDITMODE-BEGIN*//*EDITMODE-END*/").values).toEqual({});
  });

  it("does not infer a bare const TWEAK_DEFAULTS when markers are absent", () => {
    expect(parseTweaks(`const TWEAK_DEFAULTS = {"accent":"#CC785C","weight":500};`)).toEqual({
      status: "none",
    });
  });
});

describe("replaceEditmodeBlock (upstream) as replaceTweakValues", () => {
  it("replaces inner JSON with new tokens", () => {
    const src = `const T = /*EDITMODE-BEGIN*/{"a":1}/*EDITMODE-END*/;`;
    const out = replaceTweakValues(src, { a: 2, b: "x" });
    expect(out).not.toBeNull();
    expect(ok(out ?? "").values).toEqual({ a: 2, b: "x" });
  });

  it("leaves a document without a marker alone (Amble returns null; upstream returned the source)", () => {
    expect(replaceTweakValues("no markers here", { x: 1 })).toBeNull();
  });

  it("round-trips parse, replace, parse", () => {
    const src = `/*EDITMODE-BEGIN*/{"a":1}/*EDITMODE-END*/`;
    const next = { ...ok(src).values, b: true };
    const out = replaceTweakValues(src, next);
    expect(ok(out ?? "").values).toEqual({ a: 1, b: true });
  });

  it("keeps everything outside the block byte for byte", () => {
    const src = `<script>\nconst T = /*EDITMODE-BEGIN*/{"a":1}/*EDITMODE-END*/;\nfunction App(){}\n</script>`;
    const out = replaceTweakValues(src, { a: 2 }) ?? "";
    expect(out.startsWith("<script>\nconst T = /*EDITMODE-BEGIN*/")).toBe(true);
    expect(out.endsWith("/*EDITMODE-END*/;\nfunction App(){}\n</script>")).toBe(true);
  });
});

describe("TWEAK-SCHEMA block (upstream parseTweakSchema)", () => {
  it("parses each kind of entry", () => {
    const src = `/*EDITMODE-BEGIN*/{"accentColor":"#fff","radius":8,"density":"compact","showFooter":true,"caption":"x"}/*EDITMODE-END*/
    const TWEAK_SCHEMA = /*TWEAK-SCHEMA-BEGIN*/{
      "accentColor": { "kind": "color" },
      "radius": { "kind": "number", "min": 0, "max": 32, "step": 2, "unit": "px" },
      "density": { "kind": "enum", "options": ["compact", "comfortable"] },
      "showFooter": { "kind": "boolean" },
      "caption": { "kind": "string", "placeholder": "Footer line" }
    }/*TWEAK-SCHEMA-END*/;`;
    expect(ok(src).schema).toEqual({
      accentColor: { kind: "color" },
      radius: { kind: "number", min: 0, max: 32, step: 2, unit: "px" },
      density: { kind: "enum", options: ["compact", "comfortable"] },
      showFooter: { kind: "boolean" },
      caption: { kind: "string", placeholder: "Footer line" },
    });
  });

  it("returns an empty schema when no schema block is present", () => {
    expect(ok("/*EDITMODE-BEGIN*/{}/*EDITMODE-END*/").schema).toEqual({});
  });

  it("returns an empty schema for an empty inner", () => {
    expect(
      ok("/*EDITMODE-BEGIN*/{}/*EDITMODE-END*//*TWEAK-SCHEMA-BEGIN*//*TWEAK-SCHEMA-END*/").schema,
    ).toEqual({});
  });

  const withSchema = (schema: string) =>
    `/*EDITMODE-BEGIN*/{"a":1}/*EDITMODE-END*//*TWEAK-SCHEMA-BEGIN*/${schema}/*TWEAK-SCHEMA-END*/`;

  it("reports invalid JSON", () => {
    expect(parseTweaks(withSchema("{not json}"))).toMatchObject({
      status: "invalid",
      reason: expect.stringContaining("TWEAK-SCHEMA block is not valid JSON"),
    });
  });

  it.each([
    ["an entry without a kind", '{ "a": { "label": "no kind" } }'],
    ["an unknown kind", '{ "a": { "kind": "rainbow" } }'],
    ["an enum without options", '{ "a": { "kind": "enum" } }'],
    ["an enum with an empty options array", '{ "a": { "kind": "enum", "options": [] } }'],
    ["an enum with non-string options", '{ "a": { "kind": "enum", "options": ["a", 1] } }'],
    ["a number with a string min", '{ "a": { "kind": "number", "min": "0" } }'],
    ["a number with a zero step", '{ "a": { "kind": "number", "step": 0 } }'],
  ])("rejects %s", (_name, schema) => {
    expect(parseTweaks(withSchema(schema))).toMatchObject({
      status: "invalid",
      reason: expect.stringContaining('The schema entry for "a" is not valid'),
    });
  });
});

describe("TWEAK-SCHEMA divergence from upstream", () => {
  it("drops a non-string placeholder instead of rejecting the entry (upstream rejected it)", () => {
    const src =
      '/*EDITMODE-BEGIN*/{"a":"x"}/*EDITMODE-END*//*TWEAK-SCHEMA-BEGIN*/{"a":{"kind":"string","placeholder":42}}/*TWEAK-SCHEMA-END*/';
    expect(ok(src).schema).toEqual({ a: { kind: "string" } });
  });
});

describe("source-backed tweak diagnostics (upstream inspectTweakSource)", () => {
  it("does not infer controls from CSS variables or unmarked JavaScript defaults", () => {
    expect(parseTweaks(":root{--accent:#27634c;--radius:16px}").status).toBe("none");
    expect(parseTweaks('const TWEAK_DEFAULTS = { accent: "#27634c" };').status).toBe("none");
  });

  it("distinguishes an intentionally empty declaration from missing controls", () => {
    const parsed = ok("/*EDITMODE-BEGIN*/{}/*EDITMODE-END*/");
    expect(parsed.controls).toEqual([]);
    expect(parsed.values).toEqual({});
  });

  it("returns exact source-backed values and widget schema", () => {
    expect(
      parseTweaks(
        'const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{"radius":16}/*EDITMODE-END*/;' +
          'const TWEAK_SCHEMA = /*TWEAK-SCHEMA-BEGIN*/{"radius":{"kind":"number","min":8,"max":24}}/*TWEAK-SCHEMA-END*/;',
      ),
    ).toMatchObject({
      status: "ok",
      values: { radius: 16 },
      schema: { radius: { kind: "number", min: 8, max: 24 } },
    });
  });

  it.each([
    "/*EDITMODE-BEGIN*/{radius:16}/*EDITMODE-END*/",
    '/*EDITMODE-BEGIN*/{"radius":{}}/*EDITMODE-END*/',
    '/*EDITMODE-BEGIN*/{"radius":16}/*EDITMODE-END*/ /*TWEAK-SCHEMA-BEGIN*/{"radius":{"kind":"unknown"}}/*TWEAK-SCHEMA-END*/',
  ])("surfaces malformed declarations without throwing: %s", (source) => {
    expect(parseTweaks(source)).toMatchObject({ status: "invalid", reason: expect.any(String) });
  });
});
