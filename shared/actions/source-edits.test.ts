import { describe, expect, test } from "vitest";
import { designSourceEdit, sourceEditMethods, sourceEditOperationNames } from "./source-edits";

const scope = { projectId: "p", workspaceId: "w" };

describe("design_source_edit", () => {
  test("lists the methods and the operation name", () => {
    expect([...sourceEditMethods]).toEqual(["inspect", "apply", "applyBatch", "undo", "redo"]);
    expect(designSourceEdit.name).toBe("design_source_edit");
    expect([...sourceEditOperationNames]).toEqual(["design_source_edit"]);
  });

  test("is panel only, not offered to agents", () => {
    expect(designSourceEdit).not.toHaveProperty("agent");
  });

  test.each(sourceEditMethods)("accepts method %s with any request object", (method) => {
    const input = { ...scope, method, request: { schemaVersion: 1, anything: [1, 2] } };
    expect(designSourceEdit.input.parse(input)).toEqual(input);
  });

  test("rejects an unknown method, a missing request and a non-object request", () => {
    expect(designSourceEdit.input.safeParse({ ...scope, method: "delete", request: {} }).success).toBe(
      false,
    );
    expect(designSourceEdit.input.safeParse({ ...scope, method: "undo" }).success).toBe(false);
    expect(
      designSourceEdit.input.safeParse({ ...scope, method: "undo", request: "x" }).success,
    ).toBe(false);
  });

  test("rejects unknown top-level keys and a missing scope", () => {
    expect(
      designSourceEdit.input.safeParse({ ...scope, method: "undo", request: {}, extra: 1 }).success,
    ).toBe(false);
    expect(designSourceEdit.input.safeParse({ method: "undo", request: {} }).success).toBe(false);
  });

  test("output needs schemaVersion 1 and a status but keeps extra fields", () => {
    const ok = { schemaVersion: 1, status: "applied", extra: { a: 1 } };
    expect(designSourceEdit.output.parse(ok)).toEqual(ok);
    expect(designSourceEdit.output.safeParse({ schemaVersion: 2, status: "x" }).success).toBe(false);
    expect(designSourceEdit.output.safeParse({ schemaVersion: 1 }).success).toBe(false);
  });
});
