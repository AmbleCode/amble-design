/**
 * Inherited from Open CoDesign (OpenCoworkAI/open-codesign):
 * packages/core/src/brand/color.test.ts at commit 88aaf2aac5741b3b2da0d27fce79a6baa46dde15.
 * Copyright (c) 2026 OpenCoworkAI Contributors. MIT License; full text in
 * ../LICENSE-open-codesign. See docs/test-inheritance.md.
 *
 * Adapted: upstream `cssColorToHex` returns `{ ok, hex, clamped }` or `{ ok: false, reason }`.
 * Amble's `toHex` (./design-tokens) returns a lowercase `#rrggbb`, `#rrggbbaa` for translucent
 * colours, or null. The hex, rgb() and hsl() inputs and their opaque results are kept; the
 * alpha cases assert Amble's `#rrggbbaa` form. oklch() is not converted by Amble (it is kept
 * as written, with a warning), so those cases are not copied.
 */
import { describe, expect, it } from "vitest";
import { toHex } from "./design-tokens";

describe("toHex: hex (upstream hex cases)", () => {
  it.each([
    ["#fff", "#ffffff"],
    ["#ABC", "#aabbcc"],
    ["#FFAA00", "#ffaa00"],
    ["#f00f", "#ff0000"],
    ["#ff0000ff", "#ff0000"],
  ])("%s -> %s", (input, hex) => {
    expect(toHex(input)).toBe(hex);
  });

  it.each([
    ["#f008", "#ff000088"],
    ["#ff000080", "#ff000080"],
  ])("keeps the alpha of %s as %s", (input, hex) => {
    expect(toHex(input)).toBe(hex);
  });

  it.each(["#ggg", "#12345", "#", "fff"])("returns null for %s", (input) => {
    expect(toHex(input)).toBeNull();
  });
});

describe("toHex: rgb() (upstream rgb cases)", () => {
  it.each([
    ["rgb(255, 0, 0)", "#ff0000"],
    ["rgb(255 128 0)", "#ff8000"],
    ["rgba(255, 0, 0, 1)", "#ff0000"],
    ["rgb(255 0 0 / 100%)", "#ff0000"],
    ["rgb(100% 50% 0%)", "#ff8000"],
    ["RGB(0,0,0)", "#000000"],
  ])("%s -> %s", (input, hex) => {
    expect(toHex(input)).toBe(hex);
  });

  it.each([
    ["rgb(255 0 0 / 50%)", "#ff000080"],
    ["rgba(0, 0, 0, .5)", "#00000080"],
    ["rgb(0 0 0 / 0)", "#00000000"],
  ])("writes the alpha of %s as %s", (input, hex) => {
    expect(toHex(input)).toBe(hex);
  });

  it("clamps a channel outside 0-255", () => {
    expect(toHex("rgb(300 -4 0)")).toBe("#ff0000");
  });

  it.each([
    "rgb(1 2)",
    "rgb(1 2 3 4 5)",
    "rgb(1, 2, 3, 4, 5)",
    "rgb(1 2 3 / 0.5 / 0.2)",
    "rgb()",
    "rgb(1deg 2 3)",
    "rgb(red)",
  ])("returns null for %s", (input) => {
    expect(toHex(input)).toBeNull();
  });
});

describe("toHex: hsl() (upstream hsl cases)", () => {
  it.each([
    ["hsl(0 100% 50%)", "#ff0000"],
    ["hsl(120, 100%, 25%)", "#008000"],
    ["hsl(210 50% 40%)", "#336699"],
    ["hsl(30deg 80% 60%)", "#eb9947"],
    ["hsl(-120 100% 50%)", "#0000ff"],
    ["hsl(0.5turn 100% 50%)", "#00ffff"],
    ["hsl(200grad 100% 50%)", "#00ffff"],
    ["hsla(0, 0%, 100%, 1)", "#ffffff"],
    ["hsl(359 100% 50%)", "#ff0004"],
  ])("%s -> %s", (input, hex) => {
    expect(toHex(input)).toBe(hex);
  });

  it("writes the alpha of a translucent hsl()", () => {
    expect(toHex("hsl(0 100% 50% / 0.5)")).toBe("#ff000080");
  });

  it("converts a hue in radians", () => {
    expect(toHex(`hsl(${Math.PI}rad 100% 50%)`)).toBe("#00ffff");
  });

  it.each(["hsl(0 100 50)", "hsl(0 100%)", "hsl(red 100% 50%)"])("returns null for %s", (input) => {
    expect(toHex(input)).toBeNull();
  });
});
