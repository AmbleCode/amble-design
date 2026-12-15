import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");

describe("the screen's operation routes", () => {
  it("routes every operation the screen's bridge calls", () => {
    const called = [...read("./seam.ts").matchAll(/\brpc\(\s*"([a-z_]+)"/gu)].map(
      (match) => match[1],
    );
    const routed = new Set(
      [...read("./design-app.tsx").matchAll(/^ {4}([a-z_]+): useRpc\(/gmu)].map(
        (match) => match[1],
      ),
    );
    expect(called.length).toBeGreaterThan(20);
    expect([...new Set(called.filter((name) => !routed.has(name!)))]).toEqual([]);
  });
});
