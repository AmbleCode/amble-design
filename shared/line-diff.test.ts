import { describe, expect, test } from "vitest";
import { diffHunks, diffLines, splitLines, type DiffOp } from "./line-diff";

function apply(ops: readonly DiffOp[]): { oldText: string[]; newText: string[] } {
  return {
    oldText: ops.filter((op) => op.type !== "add").map((op) => op.line),
    newText: ops.filter((op) => op.type !== "remove").map((op) => op.line),
  };
}

describe("splitLines", () => {
  test("handles empty text, trailing newline and mixed line endings", () => {
    expect(splitLines("")).toEqual([]);
    expect(splitLines("a\nb\n")).toEqual(["a", "b"]);
    expect(splitLines("a\r\nb\rc")).toEqual(["a", "b", "c"]);
    expect(splitLines("\n")).toEqual([""]);
  });
});

describe("diffLines", () => {
  test("identical text has no changes", () => {
    const diff = diffLines("a\nb\nc\n", "a\nb\nc\n");
    expect(diff.identical).toBe(true);
    expect(diff.added).toBe(0);
    expect(diff.removed).toBe(0);
    expect(diff.ops.every((op) => op.type === "equal")).toBe(true);
  });

  test("reports one replaced line with correct numbers", () => {
    const diff = diffLines("a\nb\nc", "a\nB\nc");
    expect(diff.added).toBe(1);
    expect(diff.removed).toBe(1);
    expect(diff.ops).toEqual([
      { type: "equal", line: "a", oldLine: 1, newLine: 1 },
      { type: "remove", line: "b", oldLine: 2 },
      { type: "add", line: "B", newLine: 2 },
      { type: "equal", line: "c", oldLine: 3, newLine: 3 },
    ]);
  });

  test("insertions and deletions reproduce both sides", () => {
    const oldText = "one\ntwo\nthree\nfour\nfive\nsix";
    const newText = "zero\none\nthree\nfour\nfive-and-a-half\nsix\nseven";
    const diff = diffLines(oldText, newText);
    const sides = apply(diff.ops);
    expect(sides.oldText).toEqual(oldText.split("\n"));
    expect(sides.newText).toEqual(newText.split("\n"));
    expect(diff.truncated).toBe(false);
  });

  test("diffing against empty text is all additions or all removals", () => {
    expect(diffLines("", "a\nb")).toMatchObject({ added: 2, removed: 0 });
    expect(diffLines("a\nb", "")).toMatchObject({ added: 0, removed: 2 });
    expect(diffLines("", "").identical).toBe(true);
  });

  test("finds a minimal script for interleaved edits", () => {
    const diff = diffLines("a\nb\nc\nd\ne\nf", "a\nc\nd\nx\ne\nf");
    expect(diff.removed).toBe(1);
    expect(diff.added).toBe(1);
  });

  test("random edits always rebuild both texts", () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let round = 0; round < 60; round += 1) {
      const base = Array.from({ length: 5 + Math.floor(random() * 40) }, (_, i) => `line ${i}`);
      const edited = base.filter(() => random() > 0.2);
      for (let insert = 0; insert < 4; insert += 1) {
        edited.splice(Math.floor(random() * (edited.length + 1)), 0, `new ${round}-${insert}`);
      }
      const diff = diffLines(base.join("\n"), edited.join("\n"));
      const sides = apply(diff.ops);
      expect(sides.oldText).toEqual(base);
      expect(sides.newText).toEqual(edited);
    }
  });

  test("a huge rewrite stays bounded and still rebuilds both texts", () => {
    const oldLines = Array.from({ length: 6000 }, (_, i) => `old ${i}`);
    const newLines = Array.from({ length: 6000 }, (_, i) => `new ${i}`);
    const started = Date.now();
    const diff = diffLines(oldLines.join("\n"), newLines.join("\n"));
    expect(Date.now() - started).toBeLessThan(5000);
    expect(diff.truncated).toBe(true);
    const sides = apply(diff.ops);
    expect(sides.oldText).toEqual(oldLines);
    expect(sides.newText).toEqual(newLines);
  });

  test("a document over the line limit skips the search", () => {
    const base = Array.from({ length: 30_000 }, (_, i) => `row ${i}`);
    const changed = [...base];
    changed[100] = "changed";
    changed[29_000] = "changed too";
    const diff = diffLines(base.join("\n"), changed.join("\n"), {
      maxEditDistance: 1000,
      maxMiddleLines: 1000,
    });
    expect(diff.truncated).toBe(true);
    expect(apply(diff.ops).newText).toEqual(changed);
  });
});

describe("diffHunks", () => {
  test("keeps context lines around changes and merges close hunks", () => {
    const oldText = Array.from({ length: 30 }, (_, i) => `l${i}`).join("\n");
    const lines = oldText.split("\n");
    lines[3] = "changed-3";
    lines[6] = "changed-6";
    lines[25] = "changed-25";
    const diff = diffLines(oldText, lines.join("\n"));
    const hunks = diffHunks(diff, 2);
    expect(hunks).toHaveLength(2);
    expect(hunks[0]!.start).toBe(1);
    expect(hunks[1]!.ops.some((op) => op.line === "changed-25")).toBe(true);
  });

  test("identical documents have no hunks", () => {
    expect(diffHunks(diffLines("a\nb", "a\nb"))).toEqual([]);
  });
});
