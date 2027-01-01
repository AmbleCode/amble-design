import { describe, expect, test } from "vitest";
import {
  checkDesign,
  checkOperationNames,
  decomposeToUiKit,
  verifyUiKitParity,
  verifyUiKitVisualParity,
} from "./checks";

const scope = { projectId: "p", workspaceId: "w" };
const art = { ...scope, artifactId: "page-1" };
const ok = (c: { input: { safeParse(v: unknown): { success: boolean } } }, v: unknown) =>
  c.input.safeParse(v).success;

describe("check_design input", () => {
  test("accepts just the scope and artifact", () => {
    expect(ok(checkDesign, art)).toBe(true);
  });

  test("rejects a bad artifact id and unknown keys", () => {
    expect(ok(checkDesign, { ...art, artifactId: "Page" })).toBe(false);
    expect(ok(checkDesign, { ...scope })).toBe(false);
    expect(ok(checkDesign, { ...art, extra: 1 })).toBe(false);
  });

  test("viewport bounds are 240..2560 by 240..1600 integers", () => {
    expect(ok(checkDesign, { ...art, viewport: { width: 240, height: 240 } })).toBe(true);
    expect(ok(checkDesign, { ...art, viewport: { width: 2560, height: 1600 } })).toBe(true);
    expect(ok(checkDesign, { ...art, viewport: { width: 239, height: 800 } })).toBe(false);
    expect(ok(checkDesign, { ...art, viewport: { width: 2561, height: 800 } })).toBe(false);
    expect(ok(checkDesign, { ...art, viewport: { width: 800, height: 239 } })).toBe(false);
    expect(ok(checkDesign, { ...art, viewport: { width: 800, height: 1601 } })).toBe(false);
    expect(ok(checkDesign, { ...art, viewport: { width: 800.5, height: 800 } })).toBe(false);
    expect(ok(checkDesign, { ...art, viewport: { width: 800 } })).toBe(false);
    expect(ok(checkDesign, { ...art, viewport: { width: 800, height: 800, dpr: 2 } })).toBe(false);
  });

  test("fullPage must be a boolean", () => {
    expect(ok(checkDesign, { ...art, fullPage: true })).toBe(true);
    expect(ok(checkDesign, { ...art, fullPage: "yes" })).toBe(false);
  });

  test("accepts every step action", () => {
    const steps = [
      { action: "click", selector: "#a" },
      { action: "fill", selector: "#a", value: "x" },
      { action: "select", selector: "#a", value: "x" },
      { action: "press", selector: "#a", key: "Enter" },
      { action: "assert", selector: "#a", visible: true, text: "hi", value: "v" },
      { action: "assert", selector: "#a" },
    ];
    expect(ok(checkDesign, { ...art, steps })).toBe(true);
  });

  test("rejects invalid steps", () => {
    const bad = (step: unknown) => ok(checkDesign, { ...art, steps: [step] });
    expect(bad({ action: "hover", selector: "#a" })).toBe(false);
    expect(bad({ action: "click", selector: "" })).toBe(false);
    expect(bad({ action: "click", selector: "a".repeat(257) })).toBe(false);
    expect(bad({ action: "click", selector: "a".repeat(256) })).toBe(true);
    expect(bad({ action: "click", selector: "#a", value: "x" })).toBe(false);
    expect(bad({ action: "fill", selector: "#a" })).toBe(false);
    expect(bad({ action: "fill", selector: "#a", value: "a".repeat(2_001) })).toBe(false);
    expect(bad({ action: "press", selector: "#a", key: "Space" })).toBe(false);
    expect(bad({ action: "assert", selector: "#a", text: "" })).toBe(false);
    expect(bad({ action: "assert", selector: "#a", text: "a".repeat(2_001) })).toBe(false);
  });

  test("at most 16 steps", () => {
    const step = { action: "click", selector: "#a" };
    expect(ok(checkDesign, { ...art, steps: Array(16).fill(step) })).toBe(true);
    expect(ok(checkDesign, { ...art, steps: Array(17).fill(step) })).toBe(false);
  });
});

describe("check_design output", () => {
  const good = {
    status: "ok",
    errors: [{ message: "m" }],
    warnings: [{ message: "w", source: "s", lineno: 3 }],
    blockedRemote: ["https://x.test"],
    layoutIssues: [
      { check: "overflow", viewportWidth: 360, selector: "body", message: "m", measured: 400, limit: 360 },
    ],
    metrics: { nodes: 1, width: 2, height: 3, loadMs: 4 },
    visibleText: "hi",
    steps: [{ index: 0, action: "click", selector: "#a", ok: true }],
    screenshotPath: null,
  };

  test("accepts a full result and allows steps to be omitted", () => {
    expect(checkDesign.output.safeParse(good).success).toBe(true);
    const { steps: _steps, ...rest } = good;
    expect(checkDesign.output.safeParse(rest).success).toBe(true);
  });

  test("rejects an unknown status, a missing metric and extra fields", () => {
    expect(checkDesign.output.safeParse({ ...good, status: "fine" }).success).toBe(false);
    expect(
      checkDesign.output.safeParse({ ...good, metrics: { nodes: 1, width: 2, height: 3 } }).success,
    ).toBe(false);
    expect(checkDesign.output.safeParse({ ...good, extra: 1 }).success).toBe(false);
    expect(checkDesign.output.safeParse({ ...good, screenshotPath: undefined }).success).toBe(false);
  });
});

describe("decompose_to_ui_kit", () => {
  const base = {
    ...art,
    slug: "my-kit",
    indexHtml: "<html></html>",
    components: [{ name: "Button", filename: "Button.tsx", source: "export {}" }],
    tokens: [{ name: "--a", value: "#fff", category: "color" }],
  };

  test("accepts a kit", () => {
    expect(ok(decomposeToUiKit, base)).toBe(true);
    expect(ok(decomposeToUiKit, { ...base, components: [], tokens: [] })).toBe(true);
    expect(ok(decomposeToUiKit, { ...base, readmeNotes: "n" })).toBe(true);
  });

  test("slug is lower-case kebab and at most 60 characters", () => {
    for (const slug of ["a", "a-b-c", "a1-2b"]) expect(ok(decomposeToUiKit, { ...base, slug })).toBe(true);
    for (const slug of ["", "A", "a_b", "-a", "a-", "a--b", "a b", "../x"]) {
      expect(ok(decomposeToUiKit, { ...base, slug })).toBe(false);
    }
    expect(ok(decomposeToUiKit, { ...base, slug: "a".repeat(60) })).toBe(true);
    expect(ok(decomposeToUiKit, { ...base, slug: "a".repeat(61) })).toBe(false);
  });

  test("component filename must be a safe script file name", () => {
    const withFile = (filename: string) =>
      ok(decomposeToUiKit, { ...base, components: [{ name: "B", filename, source: "" }] });
    for (const f of ["A.tsx", "a.jsx", "a.ts", "a.js", "_a.tsx", "a-b.c.tsx"]) {
      expect(withFile(f)).toBe(true);
    }
    for (const f of ["a.css", "a", "a.tsx.txt", "../a.tsx", "dir/a.tsx", ".a.tsx", "-a.tsx", "a b.tsx"]) {
      expect(withFile(f)).toBe(false);
    }
  });

  test("component and token limits", () => {
    const comp = { name: "B", filename: "B.tsx", source: "" };
    expect(ok(decomposeToUiKit, { ...base, components: Array(40).fill(comp) })).toBe(true);
    expect(ok(decomposeToUiKit, { ...base, components: Array(41).fill(comp) })).toBe(false);
    expect(
      ok(decomposeToUiKit, { ...base, components: [{ ...comp, source: "a".repeat(200_001) }] }),
    ).toBe(false);
    expect(
      ok(decomposeToUiKit, { ...base, components: [{ ...comp, propsSummary: "a".repeat(601) }] }),
    ).toBe(false);
    expect(ok(decomposeToUiKit, { ...base, components: [{ ...comp, name: "" }] })).toBe(false);
    const token = { name: "--a", value: "1", category: "radius" };
    expect(ok(decomposeToUiKit, { ...base, tokens: Array(300).fill(token) })).toBe(true);
    expect(ok(decomposeToUiKit, { ...base, tokens: Array(301).fill(token) })).toBe(false);
    expect(ok(decomposeToUiKit, { ...base, tokens: [{ ...token, value: "" }] })).toBe(false);
    expect(ok(decomposeToUiKit, { ...base, tokens: [{ ...token, category: "motion" }] })).toBe(false);
    expect(ok(decomposeToUiKit, { ...base, readmeNotes: "a".repeat(4_001) })).toBe(false);
  });

  test("indexHtml is capped at two million characters and the input is strict", () => {
    expect(ok(decomposeToUiKit, { ...base, indexHtml: "a".repeat(2_000_001) })).toBe(false);
    expect(ok(decomposeToUiKit, { ...base, extra: 1 })).toBe(false);
    const { slug: _s, ...noSlug } = base;
    expect(ok(decomposeToUiKit, noSlug)).toBe(false);
  });

  test("every token category is accepted", () => {
    for (const category of ["color", "spacing", "typography", "radius", "shadow"]) {
      expect(ok(decomposeToUiKit, { ...base, tokens: [{ name: "n", value: "v", category }] })).toBe(
        true,
      );
    }
  });
});

describe("verify_ui_kit_parity", () => {
  test("needs a slug", () => {
    expect(ok(verifyUiKitParity, { ...art, slug: "kit" })).toBe(true);
    expect(ok(verifyUiKitParity, art)).toBe(false);
    expect(ok(verifyUiKitParity, { ...art, slug: "Kit" })).toBe(false);
    expect(ok(verifyUiKitParity, { ...art, slug: "kit", x: 1 })).toBe(false);
  });

  test("output status is ok or needs_iteration", () => {
    const out = { parityScore: 0.9, status: "ok", signals: { a: 1 }, counts: { b: 2 }, gaps: [] };
    expect(verifyUiKitParity.output.safeParse(out).success).toBe(true);
    expect(verifyUiKitParity.output.safeParse({ ...out, status: "failed" }).success).toBe(false);
    expect(
      verifyUiKitParity.output.safeParse({ ...out, gaps: [{ kind: "k", message: "m" }] }).success,
    ).toBe(true);
    expect(verifyUiKitParity.output.safeParse({ ...out, gaps: [{ kind: "k" }] }).success).toBe(false);
  });
});

describe("verify_ui_kit_visual_parity", () => {
  const base = { ...art, slug: "kit" };

  test("first call needs only the slug", () => {
    expect(ok(verifyUiKitVisualParity, base)).toBe(true);
  });

  test("checks: boolean verdicts, reason up to 600, at most 12", () => {
    const check = { id: "q1", passed: true, reason: "ok" };
    expect(ok(verifyUiKitVisualParity, { ...base, checks: Array(12).fill(check) })).toBe(true);
    expect(ok(verifyUiKitVisualParity, { ...base, checks: Array(13).fill(check) })).toBe(false);
    expect(
      ok(verifyUiKitVisualParity, { ...base, checks: [{ ...check, reason: "a".repeat(601) }] }),
    ).toBe(false);
    expect(ok(verifyUiKitVisualParity, { ...base, checks: [{ ...check, passed: "yes" }] })).toBe(
      false,
    );
    expect(ok(verifyUiKitVisualParity, { ...base, checks: [{ id: "q1", passed: true }] })).toBe(
      false,
    );
  });

  test("gaps: kind and severity enums, text limits, at most 8", () => {
    const gap = { kind: "layout", severity: "high", description: "d", suggestion: "s" };
    expect(ok(verifyUiKitVisualParity, { ...base, gaps: Array(8).fill(gap) })).toBe(true);
    expect(ok(verifyUiKitVisualParity, { ...base, gaps: Array(9).fill(gap) })).toBe(false);
    expect(ok(verifyUiKitVisualParity, { ...base, gaps: [{ ...gap, kind: "motion" }] })).toBe(false);
    expect(ok(verifyUiKitVisualParity, { ...base, gaps: [{ ...gap, severity: "urgent" }] })).toBe(
      false,
    );
    expect(
      ok(verifyUiKitVisualParity, { ...base, gaps: [{ ...gap, description: "a".repeat(601) }] }),
    ).toBe(false);
    expect(
      ok(verifyUiKitVisualParity, { ...base, gaps: [{ ...gap, suggestion: "a".repeat(601) }] }),
    ).toBe(false);
    for (const kind of ["layout", "color", "typography", "spacing", "content", "component", "other"]) {
      expect(ok(verifyUiKitVisualParity, { ...base, gaps: [{ ...gap, kind }] })).toBe(true);
    }
  });

  test("summary is capped at 1000 characters", () => {
    expect(ok(verifyUiKitVisualParity, { ...base, summary: "a".repeat(1_000) })).toBe(true);
    expect(ok(verifyUiKitVisualParity, { ...base, summary: "a".repeat(1_001) })).toBe(false);
  });

  test("output statuses and optional questions", () => {
    const out = { status: "needs_judgement", sourceScreenshotPath: "a", candidateScreenshotPath: "b" };
    expect(verifyUiKitVisualParity.output.safeParse(out).success).toBe(true);
    for (const status of ["verified", "needs_review", "needs_iteration", "failed"]) {
      expect(verifyUiKitVisualParity.output.safeParse({ ...out, status }).success).toBe(true);
    }
    expect(verifyUiKitVisualParity.output.safeParse({ ...out, status: "ok" }).success).toBe(false);
    expect(
      verifyUiKitVisualParity.output.safeParse({ ...out, questions: [{ id: "q", question: "?" }] })
        .success,
    ).toBe(true);
    expect(
      verifyUiKitVisualParity.output.safeParse({ ...out, report: { any: [1] } }).success,
    ).toBe(true);
  });
});

test("checkOperationNames lists the four operations", () => {
  expect([...checkOperationNames]).toEqual([
    "check_design",
    "decompose_to_ui_kit",
    "verify_ui_kit_parity",
    "verify_ui_kit_visual_parity",
  ]);
});
