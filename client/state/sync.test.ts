import { describe, expect, test } from "vitest";
import type { DesignArtifact } from "../../shared/design";
import { artifactChanged, DESIGN_POLL_MS, staleDocumentIds } from "./sync";

const base: DesignArtifact = {
  id: "landing",
  title: "Landing",
  kind: "page",
  revision: 2,
  bytes: 100,
  createdAt: 1,
  updatedAt: 10,
};

describe("artifactChanged", () => {
  test("is false for identical metadata", () => {
    expect(artifactChanged(base, { ...base })).toBe(false);
  });

  test.each([
    ["revision", { revision: 3 }],
    ["updatedAt", { updatedAt: 11 }],
    ["title", { title: "Renamed" }],
    ["bytes", { bytes: 101 }],
    ["kind", { kind: "deck" as const }],
  ])("detects a changed %s", (_name, patch) => {
    expect(artifactChanged(base, { ...base, ...patch })).toBe(true);
  });
});

describe("staleDocumentIds", () => {
  test("lists only cached documents older than the snapshot", () => {
    const other = { ...base, id: "deck", title: "Deck" };
    const cache = new Map([
      ["landing", { ...base, revision: 1 }],
      ["deck", { ...other }],
    ]);
    expect(staleDocumentIds([base, other], (id) => cache.get(id))).toEqual(["landing"]);
  });

  test("ignores artifacts with no cached document", () => {
    expect(staleDocumentIds([base], () => undefined)).toEqual([]);
  });
});

test("polling is modest", () => {
  expect(DESIGN_POLL_MS).toBeGreaterThanOrEqual(3_000);
  expect(DESIGN_POLL_MS).toBeLessThanOrEqual(15_000);
});
