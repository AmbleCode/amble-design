import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { designAgentOperationNames, getDesignGuide } from "./actions";
import { DESIGN_GUIDE } from "./guide";
import { EDITS_TOKENS_AND_CRITIQUE_GUIDE } from "./guide-gaps";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("guide: small edits, tokens and critique", () => {
  test("is part of get_design_guide and stays inside its output limit", () => {
    expect(DESIGN_GUIDE).toContain(EDITS_TOKENS_AND_CRITIQUE_GUIDE);
    for (const heading of ["## Small edits", "## Tokens", "## Critique pass"]) {
      expect(DESIGN_GUIDE).toContain(heading);
    }
    expect(DESIGN_GUIDE.length).toBeLessThan(getDesignGuide.output.shape.guide.maxLength ?? 20_000);
  });

  test("only names tools that exist and are offered to agents", () => {
    const tools = new Set<string>(designAgentOperationNames);
    const named = EDITS_TOKENS_AND_CRITIQUE_GUIDE.match(
      /\b(?:get|list|read|create|update|patch|export|check|validate|resolve|add|extract|set)_[a-z_]+\b/gu,
    );
    expect(named?.length).toBeGreaterThan(5);
    const unknown = [...new Set(named)].filter((name) => !tools.has(name));
    expect(unknown).toEqual([]);
  });

  test("the bundled design-review skill it points at is really in the catalogue", () => {
    const index = JSON.parse(readFileSync(path.join(root, "presets/index.json"), "utf8")) as {
      counts: Record<string, number>;
    };
    expect(index.counts.skill).toBeGreaterThan(0);
    const skill = JSON.parse(
      readFileSync(path.join(root, "presets/skill/design-review.json"), "utf8"),
    ) as {
      id: string;
      kind: string;
    };
    expect(skill).toMatchObject({ id: "design-review", kind: "skill" });
    expect(EDITS_TOKENS_AND_CRITIQUE_GUIDE).toContain("design-review");
  });

  test("the critique procedure is bounded: ranked findings, a fix, and a stop rule", () => {
    expect(EDITS_TOKENS_AND_CRITIQUE_GUIDE).toContain("at most seven");
    expect(EDITS_TOKENS_AND_CRITIQUE_GUIDE).toContain("Stop after two rounds");
    expect(EDITS_TOKENS_AND_CRITIQUE_GUIDE).toContain("Do not list a problem you did not observe");
  });
});
