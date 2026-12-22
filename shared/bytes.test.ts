import { describe, expect, test } from "vitest";
import { decodeBase64, encodeBase64 } from "./bytes";

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => new TextEncoder().encode(value);

describe("encodeBase64", () => {
  test("matches the RFC 4648 vectors", () => {
    expect(encodeBase64(text(""))).toBe("");
    expect(encodeBase64(text("f"))).toBe("Zg==");
    expect(encodeBase64(text("fo"))).toBe("Zm8=");
    expect(encodeBase64(text("foo"))).toBe("Zm9v");
    expect(encodeBase64(text("foob"))).toBe("Zm9vYg==");
    expect(encodeBase64(text("fooba"))).toBe("Zm9vYmE=");
    expect(encodeBase64(text("foobar"))).toBe("Zm9vYmFy");
  });

  test("uses the standard alphabet with + and /", () => {
    expect(encodeBase64(bytes(0xfb, 0xff, 0xbf))).toBe("+/+/");
  });

  test("agrees with Buffer for every byte value", () => {
    const all = new Uint8Array(256).map((_, i) => i);
    expect(encodeBase64(all)).toBe(Buffer.from(all).toString("base64"));
  });
});

describe("decodeBase64", () => {
  test("decodes the RFC vectors, padded or not", () => {
    expect(new TextDecoder().decode(decodeBase64("Zm9vYmE=")!)).toBe("fooba");
    expect(new TextDecoder().decode(decodeBase64("Zm9vYmE")!)).toBe("fooba");
    expect(new TextDecoder().decode(decodeBase64("Zg==")!)).toBe("f");
    expect(new TextDecoder().decode(decodeBase64("Zg")!)).toBe("f");
  });

  test("empty input decodes to no bytes", () => {
    expect(decodeBase64("")).toEqual(new Uint8Array(0));
    expect(decodeBase64("==")).toEqual(new Uint8Array(0));
  });

  test("accepts the URL-safe alphabet", () => {
    expect(decodeBase64("-_-_")).toEqual(bytes(0xfb, 0xff, 0xbf));
    expect(decodeBase64("+/+/")).toEqual(bytes(0xfb, 0xff, 0xbf));
  });

  test("ignores whitespace anywhere", () => {
    expect(new TextDecoder().decode(decodeBase64("Zm9v\n YmFy\t")!)).toBe("foobar");
  });

  test("returns null for characters outside the alphabet", () => {
    expect(decodeBase64("Zm9v!mFy")).toBeNull();
    expect(decodeBase64("Zm9\u00e9")).toBeNull();
    expect(decodeBase64("Zm9\u4e2d")).toBeNull();
  });

  test("returns null when the length leaves a lone sextet", () => {
    expect(decodeBase64("Z")).toBeNull();
    expect(decodeBase64("Zm9vY")).toBeNull();
  });

  test("round-trips every length from 0 to 40", () => {
    for (let length = 0; length <= 40; length += 1) {
      const input = new Uint8Array(length).map((_, i) => (i * 37 + 11) & 0xff);
      expect(decodeBase64(encodeBase64(input))).toEqual(input);
    }
  });

  test("agrees with Buffer on decode", () => {
    const all = new Uint8Array(300).map((_, i) => (i * 7) & 0xff);
    expect(decodeBase64(Buffer.from(all).toString("base64"))).toEqual(all);
  });
});
