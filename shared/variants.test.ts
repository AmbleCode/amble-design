import { describe, expect, test } from "vitest";
import { designArtifactSchema, type DesignArtifact } from "./design";
import { VARIANT_COMPARE_MAX, compareIds, variantGroupOf, variantLabel } from "./variants";

const make = (id: string, variantOf?: string): DesignArtifact => ({
  id,
  title: id.toUpperCase(),
  kind: "page",
  revision: 1,
  bytes: 1,
  createdAt: 1,
  updatedAt: 1,
  ...(variantOf ? { variantOf } : {}),
});

describe("variant groups", () => {
  const artifacts = [
    make("a"),
    make("a-v1", "a"),
    make("a-v2", "a"),
    make("b"),
    make("c-v", "gone"),
  ];

  test("a design with variants and each variant see the same family", () => {
    for (const id of ["a", "a-v1", "a-v2"]) {
      const group = variantGroupOf(artifacts, id);
      expect(group?.base?.id).toBe("a");
      expect(group?.variants.map((artifact) => artifact.id)).toEqual(["a-v1", "a-v2"]);
      expect(group?.current.id).toBe(id);
    }
  });

  test("a design that neither has nor is a variant has no group", () => {
    expect(variantGroupOf(artifacts, "b")).toBeNull();
    expect(variantGroupOf(artifacts, "missing")).toBeNull();
  });

  test("a variant whose original was deleted still groups, without a base", () => {
    const group = variantGroupOf(artifacts, "c-v");
    expect(group?.base).toBeNull();
    expect(group?.variants.map((artifact) => artifact.id)).toEqual(["c-v"]);
  });

  test("compare shows the original first and never more than the limit", () => {
    expect(compareIds(variantGroupOf(artifacts, "a-v2")!)).toEqual(["a", "a-v1", "a-v2"]);
    const many = [make("x"), ...Array.from({ length: 8 }, (_, index) => make(`x-${index}`, "x"))];
    expect(compareIds(variantGroupOf(many, "x")!)).toHaveLength(VARIANT_COMPARE_MAX);
    expect(compareIds(variantGroupOf(many, "x")!)[0]).toBe("x");
  });

  test("labels name the original, or nothing when it is gone", () => {
    expect(variantLabel(artifacts, artifacts[1]!)).toBe("A");
    expect(variantLabel(artifacts, artifacts[4]!)).toBeNull();
    expect(variantLabel(artifacts, artifacts[0]!)).toBeNull();
  });
});

describe("stored data", () => {
  test("artifacts from before variants still validate, and variantOf must be a valid id", () => {
    expect(designArtifactSchema.safeParse(make("a")).success).toBe(true);
    expect(designArtifactSchema.safeParse(make("a-v1", "a")).success).toBe(true);
    expect(designArtifactSchema.safeParse({ ...make("a-v1"), variantOf: "../x" }).success).toBe(
      false,
    );
  });
});
