import { describe, expect, test } from "vitest";
import {
  designSourceEdit,
  sourceEditMethods,
  sourceEditOperationNames,
} from "../../shared/actions/source-edits";
import { loadSourceEditCore } from "../source-edit/core";
import type { DesignActionContext } from "./context";
import { registerSourceEditActions, sourceEditOperationNames as reExported } from "./source-edits";

const scope = { projectId: "p", workspaceId: "w" };

function register(context: Partial<DesignActionContext>) {
  const handlers = new Map<string, (input: unknown, host: unknown) => unknown>();
  registerSourceEditActions(
    { handle: ((c: { name: string }, h: never) => handlers.set(c.name, h)) as never },
    { service: {} as never, presets: {} as never, ...context },
  );
  return handlers;
}

describe("design_source_edit action", () => {
  test("registers the single panel-only operation and re-exports its name", () => {
    expect([...register({}).keys()]).toEqual(["design_source_edit"]);
    expect(reExported).toBe(sourceEditOperationNames);
    expect("agent" in designSourceEdit && designSourceEdit.agent).toBeFalsy();
  });

  test("accepts only the five methods and a request object", () => {
    expect([...sourceEditMethods]).toEqual(["inspect", "apply", "applyBatch", "undo", "redo"]);
    const parse = (value: object) => designSourceEdit.input.safeParse({ ...scope, ...value }).success;
    for (const method of sourceEditMethods) expect(parse({ method, request: {} }), method).toBe(true);
    expect(parse({ method: "delete", request: {} })).toBe(false);
    expect(parse({ method: "apply", request: "x" })).toBe(false);
    expect(parse({ method: "apply" })).toBe(false);
    expect(parse({ method: "apply", request: {}, extra: 1 })).toBe(false);
    expect(parse({ method: "apply", request: { anything: [1] } })).toBe(true);
  });

  test("reports missing storage without a data directory", () => {
    const handler = register({}).get("design_source_edit")!;
    expect(() => handler({ ...scope, method: "inspect", request: {} }, {})).toThrow(
      "LYRE_DESIGN_STORAGE_UNAVAILABLE",
    );
  });

  test("a request that the planner cannot accept is rejected, not thrown", async () => {
    const handler = register({ dataDirectory: "unused-because-nothing-is-read" }).get(
      "design_source_edit",
    )!;
    const result = (await handler({ ...scope, method: "inspect", request: {} }, {})) as {
      status: string;
      reason: string;
      message: string;
    };
    expect(result.status).toBe("rejected");
    // Without the generated planner the add-on says so; with it the empty request is invalid.
    expect(result.reason).toBe(loadSourceEditCore() ? "invalid-input" : "unavailable");
    expect(result.message.length).toBeGreaterThan(0);
  });
});
