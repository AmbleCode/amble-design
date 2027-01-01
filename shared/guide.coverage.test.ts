import { describe, expect, test } from "vitest";
import { getDesignGuide } from "./actions";
import { DESIGN_BRIEF, DESIGN_GUIDE } from "./guide";
import { COMMENTS_AND_TWEAKS_GUIDE } from "./guide-tweaks";

describe("DESIGN_GUIDE", () => {
  test("has the main sections in order", () => {
    const headings = [
      "## Workflow",
      "## Output rules",
      "## Design methodology",
      "## Quality guard",
      "## Brand",
      "## Consistency",
      "## Safety and scope",
      "## Before you finish",
      "## Review comments",
      "## Tweaks",
    ];
    let last = -1;
    for (const heading of headings) {
      const at = DESIGN_GUIDE.indexOf(heading);
      expect(at, heading).toBeGreaterThan(last);
      last = at;
    }
  });

  test("includes the tweaks guide verbatim", () => {
    expect(DESIGN_GUIDE).toContain(COMMENTS_AND_TWEAKS_GUIDE);
  });

  test("the workflow numbers its steps from 1 to 12 without gaps", () => {
    const workflow = DESIGN_GUIDE.slice(
      DESIGN_GUIDE.indexOf("## Workflow"),
      DESIGN_GUIDE.indexOf("## Output rules"),
    );
    const numbers = [...workflow.matchAll(/^(\d+)\. /gmu)].map((m) => Number(m[1]));
    expect(numbers).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  });

  test("states the self-contained, no-external-script rules", () => {
    expect(DESIGN_GUIDE).toContain("One self-contained HTML document");
    expect(DESIGN_GUIDE).toContain("exact-version cdnjs URL");
    expect(DESIGN_GUIDE).toContain("No hotlinked stock");
  });

  test("uses LF line endings and no trailing spaces", () => {
    expect(DESIGN_GUIDE).not.toContain("\r");
    expect(DESIGN_GUIDE).not.toMatch(/[ \t]+\n/u);
  });

  test("is returned by get_design_guide within its output limit", () => {
    const output = getDesignGuide.output.shape.guide;
    expect(output.safeParse(DESIGN_GUIDE).success).toBe(true);
  });
});

describe("DESIGN_BRIEF", () => {
  test("points the agent at the guide and a self-contained document", () => {
    expect(DESIGN_BRIEF).toContain("Amble Design");
    expect(DESIGN_BRIEF).toContain("get_design_guide");
    expect(DESIGN_BRIEF).toContain("self-contained HTML document");
  });

  test("is a single line", () => {
    expect(DESIGN_BRIEF).not.toContain("\n");
  });
});
