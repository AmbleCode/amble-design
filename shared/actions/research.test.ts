import { describe, expect, test } from "vitest";
import {
  exportResearchSources,
  linkResearchSlide,
  readResearchRecords,
  recordResearchEvidence,
  recordResearchSource,
  researchOperationNames,
} from "./research";

const scope = { projectId: "p", workspaceId: "w" };
const ok = (c: { input: { safeParse(v: unknown): { success: boolean } } }, v: unknown) =>
  c.input.safeParse(v).success;

describe("record_research_source", () => {
  const base = { ...scope, url: "https://example.com/a", excerpt: "text", originalRead: true };

  test("accepts the minimum and the optional fields", () => {
    expect(ok(recordResearchSource, base)).toBe(true);
    expect(
      ok(recordResearchSource, {
        ...base,
        title: "T",
        publisher: "P",
        publishedAt: "2026",
        locator: "p. 3",
      }),
    ).toBe(true);
  });

  test("requires a valid url, an excerpt and originalRead", () => {
    expect(ok(recordResearchSource, { ...base, url: "not a url" })).toBe(false);
    const { excerpt: _e, ...noExcerpt } = base;
    expect(ok(recordResearchSource, noExcerpt)).toBe(false);
    const { originalRead: _o, ...noRead } = base;
    expect(ok(recordResearchSource, noRead)).toBe(false);
    expect(ok(recordResearchSource, { ...base, originalRead: "yes" })).toBe(false);
  });

  test("enforces size limits at the boundary", () => {
    expect(ok(recordResearchSource, { ...base, excerpt: "a".repeat(24_000) })).toBe(true);
    expect(ok(recordResearchSource, { ...base, excerpt: "a".repeat(24_001) })).toBe(false);
    expect(ok(recordResearchSource, { ...base, title: "a".repeat(2_000) })).toBe(true);
    expect(ok(recordResearchSource, { ...base, title: "a".repeat(2_001) })).toBe(false);
    expect(ok(recordResearchSource, { ...base, publishedAt: "a".repeat(101) })).toBe(false);
    expect(ok(recordResearchSource, { ...base, locator: "a".repeat(1_001) })).toBe(false);
    const longUrl = `https://example.com/${"a".repeat(4_096)}`;
    expect(ok(recordResearchSource, { ...base, url: longUrl })).toBe(false);
  });

  test("is strict", () => {
    expect(ok(recordResearchSource, { ...base, extra: 1 })).toBe(false);
  });

  test("output holds a non-empty sourceId of at most 160 characters", () => {
    expect(recordResearchSource.output.safeParse({ sourceId: "s1" }).success).toBe(true);
    expect(recordResearchSource.output.safeParse({ sourceId: "" }).success).toBe(false);
    expect(recordResearchSource.output.safeParse({ sourceId: "a".repeat(161) }).success).toBe(false);
  });
});

describe("record_research_evidence", () => {
  const base = { ...scope, claim: "c", sourceIds: ["s1"], kind: "fact" };

  test("accepts each kind", () => {
    for (const kind of ["fact", "calculation", "forecast", "inference"]) {
      expect(ok(recordResearchEvidence, { ...base, kind })).toBe(true);
    }
    expect(ok(recordResearchEvidence, { ...base, kind: "guess" })).toBe(false);
  });

  test("accepts every optional field", () => {
    expect(
      ok(recordResearchEvidence, {
        ...base,
        quote: "q",
        locator: "l",
        year: "2026",
        region: "EU",
        unit: "%",
        scope: "s",
        inputEvidenceIds: ["e1"],
        formula: "a+b",
        uncertainty: "low",
        conflict: false,
        insufficient: true,
      }),
    ).toBe(true);
  });

  test("claim must be non-empty and at most 12000 characters", () => {
    expect(ok(recordResearchEvidence, { ...base, claim: "" })).toBe(false);
    expect(ok(recordResearchEvidence, { ...base, claim: "a".repeat(12_000) })).toBe(true);
    expect(ok(recordResearchEvidence, { ...base, claim: "a".repeat(12_001) })).toBe(false);
  });

  test("source and input id lists are capped at 20 and ids are non-empty", () => {
    const twenty = Array.from({ length: 20 }, (_, i) => `s${i}`);
    expect(ok(recordResearchEvidence, { ...base, sourceIds: twenty })).toBe(true);
    expect(ok(recordResearchEvidence, { ...base, sourceIds: [...twenty, "x"] })).toBe(false);
    expect(ok(recordResearchEvidence, { ...base, sourceIds: [""] })).toBe(false);
    expect(ok(recordResearchEvidence, { ...base, inputEvidenceIds: [...twenty, "x"] })).toBe(false);
    expect(ok(recordResearchEvidence, { ...base, sourceIds: [] })).toBe(true);
  });

  test("text field limits and strictness", () => {
    expect(ok(recordResearchEvidence, { ...base, quote: "a".repeat(12_001) })).toBe(false);
    expect(ok(recordResearchEvidence, { ...base, year: "a".repeat(101) })).toBe(false);
    expect(ok(recordResearchEvidence, { ...base, region: "a".repeat(201) })).toBe(false);
    expect(ok(recordResearchEvidence, { ...base, unit: "a".repeat(101) })).toBe(false);
    expect(ok(recordResearchEvidence, { ...base, formula: "a".repeat(2_001) })).toBe(false);
    expect(ok(recordResearchEvidence, { ...base, conflict: "no" })).toBe(false);
    expect(ok(recordResearchEvidence, { ...base, extra: 1 })).toBe(false);
  });

  test("output needs evidenceId and originalRead", () => {
    expect(
      recordResearchEvidence.output.safeParse({ evidenceId: "e", originalRead: false }).success,
    ).toBe(true);
    expect(recordResearchEvidence.output.safeParse({ evidenceId: "e" }).success).toBe(false);
  });
});

describe("link_research_slide", () => {
  const base = { ...scope, artifactId: "deck-1", slideId: "s1", evidenceIds: ["e1"] };

  test("accepts a link and an empty evidence list", () => {
    expect(ok(linkResearchSlide, base)).toBe(true);
    expect(ok(linkResearchSlide, { ...base, evidenceIds: [] })).toBe(true);
  });

  test("rejects a bad artifact id, empty slide id and too many evidence ids", () => {
    expect(ok(linkResearchSlide, { ...base, artifactId: "Deck_1" })).toBe(false);
    expect(ok(linkResearchSlide, { ...base, slideId: "" })).toBe(false);
    expect(ok(linkResearchSlide, { ...base, slideId: "a".repeat(161) })).toBe(false);
    const hundred = Array.from({ length: 100 }, (_, i) => `e${i}`);
    expect(ok(linkResearchSlide, { ...base, evidenceIds: hundred })).toBe(true);
    expect(ok(linkResearchSlide, { ...base, evidenceIds: [...hundred, "x"] })).toBe(false);
    expect(ok(linkResearchSlide, { ...base, extra: 1 })).toBe(false);
  });
});

describe("export_research_sources", () => {
  test("needs a scope and artifact id", () => {
    expect(ok(exportResearchSources, { ...scope, artifactId: "deck" })).toBe(true);
    expect(ok(exportResearchSources, scope)).toBe(false);
    expect(ok(exportResearchSources, { ...scope, artifactId: "deck", x: 1 })).toBe(false);
  });

  test("output holds path, markdown and warnings", () => {
    expect(
      exportResearchSources.output.safeParse({ path: "sources.md", markdown: "#", warnings: [] })
        .success,
    ).toBe(true);
    expect(exportResearchSources.output.safeParse({ path: "x", markdown: "#" }).success).toBe(false);
  });
});

describe("read_research_records", () => {
  test("offset is an optional non-negative integer", () => {
    expect(ok(readResearchRecords, scope)).toBe(true);
    expect(ok(readResearchRecords, { ...scope, offset: 0 })).toBe(true);
    expect(ok(readResearchRecords, { ...scope, offset: 40 })).toBe(true);
    expect(ok(readResearchRecords, { ...scope, offset: -1 })).toBe(false);
    expect(ok(readResearchRecords, { ...scope, offset: 1.5 })).toBe(false);
  });

  test("output allows a null source title and requires totals", () => {
    const good = {
      sources: [{ id: "s", url: "u", title: null }],
      evidence: [{ id: "e", claim: "c", kind: "fact" }],
      totalSources: 1,
      totalEvidence: 1,
    };
    expect(readResearchRecords.output.safeParse(good).success).toBe(true);
    expect(readResearchRecords.output.safeParse({ ...good, totalSources: undefined }).success).toBe(
      false,
    );
    expect(
      readResearchRecords.output.safeParse({
        ...good,
        sources: [{ id: "s", url: "u", title: null, extra: 1 }],
      }).success,
    ).toBe(false);
  });
});

test("researchOperationNames lists every research operation", () => {
  expect([...researchOperationNames]).toEqual([
    "record_research_source",
    "record_research_evidence",
    "link_research_slide",
    "export_research_sources",
    "read_research_records",
  ]);
});
