import { describe, expect, it } from "vitest";
import { mix, parseColor } from "./tint";

describe("tint", () => {
  it("parses hex and rgb forms", () => {
    expect(parseColor("#fff")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor("#000000")).toEqual({ r: 0, g: 0, b: 0, a: 1 });
    expect(parseColor("rgba(10, 20, 30, 0.5)")).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
    expect(parseColor("hsl(1 2% 3%)")).toBeNull();
  });
  it("mixes toward the top colour and falls back to the base", () => {
    expect(mix("#ffffff", "#000000", 0.5)).toBe("rgb(128, 128, 128)");
    expect(mix("#ffffff", "#000000", 0)).toBe("rgb(0, 0, 0)");
    expect(mix("oklch(1 0 0)", "#101010", 0.5)).toBe("#101010");
  });
});
