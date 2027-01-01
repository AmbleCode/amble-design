import { describe, expect, test } from "vitest";
import { designScopeSchema, documentHtml, expectedRevision } from "./scope";

describe("designScopeSchema", () => {
  test("accepts a project and workspace", () => {
    expect(designScopeSchema.parse({ projectId: "p", workspaceId: "w" })).toEqual({
      projectId: "p",
      workspaceId: "w",
    });
  });

  test("rejects missing, empty and oversize ids", () => {
    expect(designScopeSchema.safeParse({ projectId: "p" }).success).toBe(false);
    expect(designScopeSchema.safeParse({ workspaceId: "w" }).success).toBe(false);
    expect(designScopeSchema.safeParse({ projectId: "", workspaceId: "w" }).success).toBe(false);
    expect(designScopeSchema.safeParse({ projectId: "p", workspaceId: "" }).success).toBe(false);
    expect(
      designScopeSchema.safeParse({ projectId: "p".repeat(201), workspaceId: "w" }).success,
    ).toBe(false);
  });

  test("accepts ids of exactly 200 characters", () => {
    expect(
      designScopeSchema.safeParse({ projectId: "p".repeat(200), workspaceId: "w".repeat(200) })
        .success,
    ).toBe(true);
  });

  test("is strict and rejects non-string ids", () => {
    expect(designScopeSchema.safeParse({ projectId: "p", workspaceId: "w", x: 1 }).success).toBe(
      false,
    );
    expect(designScopeSchema.safeParse({ projectId: 1, workspaceId: "w" }).success).toBe(false);
  });
});

describe("expectedRevision", () => {
  test("accepts positive integers", () => {
    expect(expectedRevision.safeParse(1).success).toBe(true);
    expect(expectedRevision.safeParse(99).success).toBe(true);
  });

  test("rejects zero, negatives, fractions and strings", () => {
    for (const bad of [0, -1, 1.5, "1", null, Number.NaN]) {
      expect(expectedRevision.safeParse(bad).success).toBe(false);
    }
  });
});

describe("documentHtml", () => {
  test("accepts up to two million characters", () => {
    expect(documentHtml.safeParse("a".repeat(2_000_000)).success).toBe(true);
    expect(documentHtml.safeParse("").success).toBe(true);
  });

  test("rejects more than two million characters", () => {
    expect(documentHtml.safeParse("a".repeat(2_000_001)).success).toBe(false);
  });
});
