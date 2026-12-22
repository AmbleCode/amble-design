import { describe, expect, test } from "vitest";
import {
  checkDesign,
  checkOperationNames,
  decomposeToUiKit,
  verifyUiKitParity,
  verifyUiKitVisualParity,
} from "../../shared/actions/checks";
import { registerCheckActions } from "./checks";
import type { DesignActionContext } from "./context";

const scope = { projectId: "p", workspaceId: "w", artifactId: "landing" };

function register(context: Partial<DesignActionContext>) {
  const handlers = new Map<string, (input: unknown, host: unknown) => unknown>();
  registerCheckActions(
    { handle: ((c: { name: string }, h: never) => handlers.set(c.name, h)) as never },
    { service: {} as never, presets: {} as never, ...context },
  );
  return handlers;
}

describe("check actions", () => {
  test("register one handler per advertised operation", () => {
    expect([...register({}).keys()].sort()).toEqual([...checkOperationNames].sort());
    expect([...checkOperationNames]).toEqual([
      "check_design",
      "decompose_to_ui_kit",
      "verify_ui_kit_parity",
      "verify_ui_kit_visual_parity",
    ]);
  });

  test("every handler reports missing storage without a data directory", () => {
    const handlers = register({});
    for (const name of checkOperationNames) {
      expect(() => handlers.get(name)!({ ...scope, slug: "acme" }, {}), name).toThrow(
        "LYRE_DESIGN_STORAGE_UNAVAILABLE",
      );
    }
  });

  test("check_design bounds the viewport, steps and keys", () => {
    const parse = (value: object) => checkDesign.input.safeParse({ ...scope, ...value }).success;
    expect(parse({})).toBe(true);
    expect(parse({ viewport: { width: 1280, height: 800 } })).toBe(true);
    expect(parse({ viewport: { width: 100, height: 800 } })).toBe(false);
    expect(parse({ viewport: { width: 2561, height: 800 } })).toBe(false);
    expect(parse({ viewport: { width: 800, height: 1601 } })).toBe(false);
    expect(parse({ steps: Array.from({ length: 17 }, () => ({ action: "click", selector: "a" })) })).toBe(
      false,
    );
    expect(parse({ steps: [{ action: "press", selector: "a", key: "Delete" }] })).toBe(false);
    expect(parse({ steps: [{ action: "press", selector: "a", key: "Enter" }] })).toBe(true);
    expect(parse({ steps: [{ action: "hover", selector: "a" }] })).toBe(false);
    expect(parse({ steps: [{ action: "click", selector: "" }] })).toBe(false);
    expect(parse({ steps: [{ action: "click", selector: "a", extra: 1 }] })).toBe(false);
    expect(parse({ extra: 1 })).toBe(false);
  });

  test("UI kit slugs are lower-case words joined by single hyphens", () => {
    const parse = (slug: string) => verifyUiKitParity.input.safeParse({ ...scope, slug }).success;
    for (const ok of ["acme", "acme-kit", "a1-b2"]) expect(parse(ok), ok).toBe(true);
    for (const bad of ["", "Acme", "acme_kit", "-acme", "acme-", "a--b", "../x", "a b", "a".repeat(61)]) {
      expect(parse(bad), bad).toBe(false);
    }
    expect(verifyUiKitVisualParity.input.safeParse({ ...scope, slug: "Bad" }).success).toBe(false);
  });

  test("decompose_to_ui_kit validates components and tokens", () => {
    const base = { ...scope, slug: "acme", indexHtml: "<h1>x</h1>", components: [], tokens: [] };
    const parse = (value: object) => decomposeToUiKit.input.safeParse({ ...base, ...value }).success;
    expect(parse({})).toBe(true);
    const component = { name: "Button", filename: "Button.tsx", source: "export {}" };
    expect(parse({ components: [component] })).toBe(true);
    expect(parse({ components: [{ ...component, filename: "Button.css" }] })).toBe(false);
    expect(parse({ components: [{ ...component, filename: "../Button.tsx" }] })).toBe(false);
    expect(parse({ components: [{ ...component, name: "" }] })).toBe(false);
    expect(parse({ components: Array.from({ length: 41 }, () => component) })).toBe(false);
    const token = { name: "brand", value: "#111", category: "color" };
    expect(parse({ tokens: [token] })).toBe(true);
    expect(parse({ tokens: [{ ...token, category: "motion" }] })).toBe(false);
    expect(parse({ tokens: [{ ...token, value: "" }] })).toBe(false);
    expect(parse({ indexHtml: "x".repeat(2_000_001) })).toBe(false);
    expect(parse({ readmeNotes: "x".repeat(4001) })).toBe(false);
  });

  test("verify_ui_kit_visual_parity accepts the agent's judgement only in full shape", () => {
    const parse = (value: object) =>
      verifyUiKitVisualParity.input.safeParse({ ...scope, slug: "acme", ...value }).success;
    expect(parse({})).toBe(true);
    expect(parse({ checks: [{ id: "layout", passed: true, reason: "same" }], summary: "ok" })).toBe(
      true,
    );
    expect(parse({ checks: [{ id: "layout", passed: "yes", reason: "same" }] })).toBe(false);
  });
});
