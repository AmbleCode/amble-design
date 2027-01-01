import { describe, expect, test } from "vitest";
import {
  exportResearchSources,
  linkResearchSlide,
  readResearchRecords,
  recordResearchEvidence,
  recordResearchSource,
} from "../../shared/actions/research";
import type { DesignActionContext } from "./context";
import { registerResearchActions } from "./research";

const scope = { projectId: "p", workspaceId: "w" };
const host = {} as never;

function register(context: Partial<DesignActionContext>) {
  const handlers = new Map<string, (input: unknown, host: unknown) => unknown>();
  registerResearchActions(
    { handle: ((c: { name: string }, h: never) => handlers.set(c.name, h)) as never },
    { service: {} as never, presets: {} as never, ...context },
  );
  return handlers;
}

describe("research actions", () => {
  test("register the five research operations", () => {
    expect([...register({}).keys()].sort()).toEqual([
      "export_research_sources",
      "link_research_slide",
      "read_research_records",
      "record_research_evidence",
      "record_research_source",
    ]);
  });

  test("every handler reports missing storage without a data directory", () => {
    const handlers = register({});
    for (const name of [
      "record_research_source",
      "record_research_evidence",
      "link_research_slide",
      "export_research_sources",
      "read_research_records",
    ]) {
      expect(() => handlers.get(name)!({ ...scope }, host), name).toThrow(
        "LYRE_DESIGN_STORAGE_UNAVAILABLE",
      );
    }
  });

  test("source input needs a web address and an excerpt within bounds", () => {
    const base = { ...scope, url: "https://example.com", excerpt: "e", originalRead: true };
    expect(recordResearchSource.input.safeParse(base).success).toBe(true);
    expect(recordResearchSource.input.safeParse({ ...base, url: "not a url" }).success).toBe(false);
    expect(recordResearchSource.input.safeParse({ ...base, excerpt: "x".repeat(24_001) }).success).toBe(
      false,
    );
    const { originalRead: _unused, ...missing } = base;
    expect(recordResearchSource.input.safeParse(missing).success).toBe(false);
    expect(recordResearchSource.input.safeParse({ ...base, extra: 1 }).success).toBe(false);
  });

  test("evidence, link, export and records inputs are bounded", () => {
    expect(
      recordResearchEvidence.input.safeParse({ ...scope, claim: "", sourceIds: [] }).success,
    ).toBe(false);
    expect(
      recordResearchEvidence.input.safeParse({
        ...scope,
        claim: "c",
        sourceIds: Array.from({ length: 21 }, (_, i) => `s${i}`),
      }).success,
    ).toBe(false);
    expect(
      linkResearchSlide.input.safeParse({
        ...scope,
        artifactId: "deck",
        slideId: "",
        evidenceIds: [],
      }).success,
    ).toBe(false);
    expect(
      exportResearchSources.input.safeParse({ ...scope, artifactId: "../x" }).success,
    ).toBe(false);
    expect(readResearchRecords.input.safeParse({ ...scope, offset: -1 }).success).toBe(false);
    expect(readResearchRecords.input.safeParse({ ...scope, offset: 20 }).success).toBe(true);
  });
});
