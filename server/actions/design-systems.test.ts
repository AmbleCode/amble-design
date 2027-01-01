import { describe, expect, test } from "vitest";
import {
  applyDesignSystem,
  createDesignSystem,
  designSystemOperationNames,
  designSystemPanelOperationNames,
  importDesignSystem,
  listDesignSystems,
  readDesignSystem,
  updateDesignSystem,
  writeDesignSystemFile,
} from "../../shared/actions/design-systems";
import { loadDesignSystemCore } from "../design-systems/core";
import type { DesignActionContext } from "./context";
import { registerDesignSystemActions } from "./design-systems";

const scope = { projectId: "p", workspaceId: "w" };

function register(context: Partial<DesignActionContext>) {
  const handlers = new Map<string, (input: unknown, host: unknown) => unknown>();
  registerDesignSystemActions(
    { handle: ((c: { name: string }, h: never) => handlers.set(c.name, h)) as never },
    { service: {} as never, presets: {} as never, ...context },
  );
  return handlers;
}
const names = [...designSystemOperationNames, ...designSystemPanelOperationNames];

describe("design system actions", () => {
  test("register every agent and panel operation exactly once", () => {
    expect([...register({}).keys()].sort()).toEqual([...names].sort());
    expect(new Set(names).size).toBe(names.length);
  });

  test("handlers fail before touching anything when storage is missing", async () => {
    const handlers = register({});
    for (const name of names) {
      await expect(
        Promise.resolve().then(() => handlers.get(name)!({ ...scope, id: "x" }, {})),
        name,
      ).rejects.toThrow("LYRE_DESIGN_STORAGE_UNAVAILABLE");
    }
  });

  test.skipIf(loadDesignSystemCore() !== null)(
    "without the generated library every handler reports the build missing",
    async () => {
      const handlers = register({ dataDirectory: "unused" });
      for (const name of names) {
        await expect(
          Promise.resolve().then(() => handlers.get(name)!({ ...scope, id: "x" }, {})),
          name,
        ).rejects.toThrow("LYRE_DESIGN_BUILD_MISSING");
      }
    },
  );

  test("contracts reject bad ids, extra keys and oversize values", () => {
    const parse = (contract: { input: { safeParse(v: unknown): { success: boolean } } }, v: object) =>
      contract.input.safeParse({ ...scope, ...v }).success;
    expect(parse(listDesignSystems, {})).toBe(true);
    expect(parse(listDesignSystems, { extra: 1 })).toBe(false);
    expect(parse(readDesignSystem, {})).toBe(false);
    expect(parse(readDesignSystem, { id: "x".repeat(81) })).toBe(false);
    expect(parse(readDesignSystem, { id: "builtin:acme" })).toBe(true);
    expect(parse(createDesignSystem, { name: "" })).toBe(false);
    expect(parse(createDesignSystem, { name: "Acme" })).toBe(true);
    expect(parse(writeDesignSystemFile, { id: "a", content: "x" })).toBe(false);
    expect(parse(updateDesignSystem, { id: "a", extra: 1 })).toBe(false);
    expect(parse(importDesignSystem, { designMd: "x".repeat(1_000_001) })).toBe(false);
    expect(parse(importDesignSystem, { assets: [{ path: "../a.png", content: "" }] })).toBe(false);
    expect(parse(importDesignSystem, { designMd: "# Brand", name: "Brand" })).toBe(true);
    expect(parse(applyDesignSystem, { id: "a" })).toBe(false);
  });
});
