import { describe, expect, test } from "vitest";
import type { CommentTarget, DesignComment } from "../../shared/comments";
import { commentBrief, filterComments, openCount, targetLabel } from "./comments-model";

function target(extra: Partial<CommentTarget> = {}): CommentTarget {
  return {
    selector: "main > h1",
    tag: "h1",
    snippet: "Build apps",
    point: { x: 0.5, y: 0.5 },
    rect: { left: 0, top: 0, width: 10, height: 10 },
    ...extra,
  };
}

function comment(
  number: number,
  status: "open" | "resolved",
  extra: Partial<DesignComment> = {},
): DesignComment {
  return {
    id: `c${number}`,
    number,
    text: `note ${number}`,
    status,
    target: target(),
    artifactRevision: 1,
    createdAt: 0,
    updatedAt: 0,
    resolvedAt: null,
    resolution: null,
    ...extra,
  } as DesignComment;
}

describe("targetLabel", () => {
  test("a null target is the whole design", () => {
    expect(targetLabel(null)).toBe("Whole design");
  });

  test("names the tag and snippet, or just the tag without a snippet", () => {
    const withSnippet = targetLabel(target());
    expect(withSnippet).toContain("h1");
    expect(withSnippet).toContain("Build apps");
    const bare = targetLabel(target({ snippet: "" }));
    expect(bare).toContain("h1");
    expect(bare).not.toContain("Build apps");
  });
});

describe("openCount and filterComments", () => {
  const list = [comment(1, "open"), comment(2, "resolved"), comment(3, "open")];

  test("counts only open comments", () => {
    expect(openCount(list)).toBe(2);
    expect(openCount([])).toBe(0);
  });

  test("filters by status and keeps order", () => {
    expect(filterComments(list, "open").map((c) => c.number)).toEqual([1, 3]);
    expect(filterComments(list, "resolved").map((c) => c.number)).toEqual([2]);
    expect(filterComments(list, "all").map((c) => c.number)).toEqual([1, 2, 3]);
  });
});

describe("commentBrief", () => {
  test("lists open comments only, with a selector line and the id", () => {
    const text = commentBrief({
      artifactId: "design-1",
      title: "Landing",
      revision: 4,
      comments: [comment(1, "open"), comment(2, "resolved"), comment(3, "open", { target: null })],
    });
    const lines = text.split("\n");
    expect(lines[0]).toContain("Landing");
    expect(lines[0]).toContain("design-1");
    expect(lines[0]).toContain("4");
    expect(text).toContain("1. note 1");
    expect(text).toContain("main > h1");
    expect(text).toContain("(id c1)");
    expect(text).not.toContain("note 2");
    expect(text).toContain("3. note 3");
    expect(text).toContain("(id c3)");
  });

  test("collapses newlines inside a comment so each stays one line", () => {
    const text = commentBrief({
      artifactId: "a",
      title: "T",
      revision: 1,
      comments: [comment(1, "open", { text: "first\n\n  second\nthird" })],
    });
    expect(text).toContain("1. first second third");
  });

  test("uses a dash for an empty snippet", () => {
    const text = commentBrief({
      artifactId: "a",
      title: "T",
      revision: 1,
      comments: [comment(1, "open", { target: target({ snippet: "" }) })],
    });
    expect(text).toContain("-");
    expect(text).not.toContain("undefined");
  });

  test("with no open comments it is just the intro and a blank line", () => {
    const text = commentBrief({ artifactId: "a", title: "T", revision: 1, comments: [] });
    expect(text.split("\n")).toHaveLength(2);
  });
});
