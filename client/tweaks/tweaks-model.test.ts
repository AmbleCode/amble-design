import { describe, expect, test } from "vitest";
import { parseTweaks, type TweakParse } from "../../shared/tweaks";
import { changedValues, formatNumber, liveValues, withEdits } from "./tweaks-model";

const SOURCE = `<script>
const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "accentColor": "#2563eb",
  "radius": 12,
  "compact": false,
  "layout": "grid"
}/*EDITMODE-END*/;
const TWEAK_SCHEMA = /*TWEAK-SCHEMA-BEGIN*/{
  "radius": { "kind": "number", "min": 0, "max": 32, "step": 2, "unit": "px" },
  "layout": { "kind": "enum", "options": ["grid", "list"] },
  "accentColor": { "kind": "color" }
}/*TWEAK-SCHEMA-END*/;
</script>`;

function parsed(): Extract<TweakParse, { status: "ok" }> {
  const result = parseTweaks(SOURCE);
  if (result.status !== "ok") throw new Error("fixture must parse");
  return result;
}

describe("withEdits", () => {
  test("applies edits by key and leaves other controls as the same objects", () => {
    const { controls } = parsed();
    const edited = withEdits(controls, { radius: 20 });
    const radius = edited.find((control) => control.key === "radius");
    expect(radius?.value).toBe(20);
    expect(radius).toMatchObject({ kind: "number", max: 32, unit: "px" });
    const other = controls.find((control) => control.key === "layout");
    expect(edited.find((control) => control.key === "layout")).toBe(other);
  });

  test("does not mutate the input and ignores keys with no control", () => {
    const { controls } = parsed();
    const before = JSON.stringify(controls);
    const edited = withEdits(controls, { nothing: 1, compact: true });
    expect(JSON.stringify(controls)).toBe(before);
    expect(edited).toHaveLength(controls.length);
    expect(edited.find((control) => control.key === "compact")?.value).toBe(true);
  });

  test("an edit of false or 0 still counts as an edit", () => {
    const { controls } = parsed();
    expect(withEdits(controls, { radius: 0 }).find((c) => c.key === "radius")?.value).toBe(0);
  });
});

describe("changedValues", () => {
  test("returns only keys whose value differs from the stored one", () => {
    const { controls } = parsed();
    expect(changedValues(controls, { radius: 12, layout: "list", compact: false })).toEqual({
      layout: "list",
    });
  });

  test("is empty with no edits", () => {
    expect(changedValues(parsed().controls, {})).toEqual({});
  });

  test("ignores edits for keys that have no control", () => {
    expect(changedValues(parsed().controls, { ghost: "x" })).toEqual({});
  });
});

describe("liveValues", () => {
  test("shows stored values with valid edits on top", () => {
    expect(liveValues(parsed(), { radius: 20 })).toMatchObject({ radius: 20, layout: "grid" });
  });

  test("drops an edit the schema rejects but keeps the valid ones", () => {
    const values = liveValues(parsed(), { accentColor: "#12", radius: 8, layout: "list" });
    expect(values.accentColor).toBe("#2563eb");
    expect(values.radius).toBe(8);
    expect(values.layout).toBe("list");
  });

  test("an out of range number and an unknown option are not sent", () => {
    const values = liveValues(parsed(), { radius: 999, layout: "carousel" });
    expect(values.radius).toBe(12);
    expect(values.layout).toBe("grid");
  });

  test("with no edits it returns the stored values", () => {
    expect(liveValues(parsed(), {})).toEqual(parsed().values);
  });
});

describe("formatNumber", () => {
  test("appends the unit", () => {
    expect(formatNumber(12, "px")).toBe("12px");
    expect(formatNumber(12, "")).toBe("12");
  });

  test("rounds to three decimals to hide float noise", () => {
    expect(formatNumber(0.1 + 0.2, "")).toBe("0.3");
    expect(formatNumber(1.23456, "em")).toBe("1.235em");
    expect(formatNumber(-0.0004, "px")).toBe("0px");
  });
});
