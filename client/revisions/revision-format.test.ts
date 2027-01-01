import { describe, expect, test } from "vitest";
import type { DesignRevisionInfo } from "../../shared/design";
import {
  diffBases,
  formatBytes,
  formatRevisionTime,
  orderedPair,
  revisionOrigin,
} from "./revision-format";

function info(revision: number, extra: Partial<DesignRevisionInfo> = {}): DesignRevisionInfo {
  return { revision, at: 0, bytes: 10, current: false, ...extra };
}

describe("formatBytes", () => {
  test("uses plain bytes below 1 KB", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1023)).toBe("1023 B");
  });

  test("keeps one decimal under 10 KB and none above", () => {
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(10 * 1024)).toBe("10 KB");
    expect(formatBytes(500 * 1024)).toBe("500 KB");
  });

  test("switches to megabytes with one decimal", () => {
    expect(formatBytes(1024 * 1024)).toBe("1.0 MB");
    expect(formatBytes(2.5 * 1024 * 1024)).toBe("2.5 MB");
  });
});

describe("formatRevisionTime", () => {
  test("is empty for an invalid timestamp", () => {
    expect(formatRevisionTime(Number.NaN)).toBe("");
  });

  test("formats a valid timestamp as a non-empty string with the day", () => {
    const text = formatRevisionTime(new Date(2026, 5, 15, 9, 30).getTime());
    expect(text.length).toBeGreaterThan(0);
    expect(text).toMatch(/15/u);
  });
});

describe("revisionOrigin", () => {
  test("names each recorded source", () => {
    expect(revisionOrigin({ source: "create" })).not.toBe("");
    expect(revisionOrigin({ source: "edit" })).not.toBe("");
    expect(revisionOrigin({ source: "import" })).not.toBe("");
    expect(revisionOrigin({ source: "duplicate" })).not.toBe("");
    const labels = new Set(
      (["create", "edit", "import", "duplicate"] as const).map((source) =>
        revisionOrigin({ source }),
      ),
    );
    expect(labels.size).toBe(4);
  });

  test("a restore names the revision it copied when known", () => {
    const plain = revisionOrigin({ source: "restore" });
    const from = revisionOrigin({ source: "restore", from: 7 });
    expect(from).toContain("7");
    expect(plain).not.toContain("7");
    expect(plain).not.toBe(from);
  });

  test("is empty when the store did not record a source", () => {
    expect(revisionOrigin({})).toBe("");
  });
});

describe("diffBases", () => {
  test("always starts with the current revision as null", () => {
    expect(diffBases([], 1)).toEqual([expect.objectContaining({ revision: null })]);
  });

  test("leaves out the current and the selected revision, keeping list order", () => {
    const list = [info(5, { current: true }), info(4), info(3), info(2), info(1)];
    const bases = diffBases(list, 3);
    expect(bases.map((base) => base.revision)).toEqual([null, 4, 2, 1]);
    expect(bases[1].label).toContain("4");
  });
});

describe("orderedPair", () => {
  test("puts the smaller revision first", () => {
    expect(orderedPair(2, 5, 9)).toEqual({ older: 2, newer: 5 });
    expect(orderedPair(8, 5, 9)).toEqual({ older: 5, newer: 8 });
  });

  test("a null base compares with the current revision", () => {
    expect(orderedPair(3, null, 9)).toEqual({ older: 3, newer: 9 });
  });

  test("selecting the same revision keeps both equal", () => {
    expect(orderedPair(4, 4, 9)).toEqual({ older: 4, newer: 4 });
  });
});
