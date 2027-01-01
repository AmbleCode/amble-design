import { describe, expect, test } from "vitest";
import { COMMENTS_AND_TWEAKS_GUIDE } from "./guide-tweaks";

describe("COMMENTS_AND_TWEAKS_GUIDE", () => {
  test("starts with a blank-line separator so it can be appended to the guide", () => {
    expect(COMMENTS_AND_TWEAKS_GUIDE.startsWith("\n\n## Review comments")).toBe(true);
  });

  test("has the comments and tweaks sections", () => {
    expect(COMMENTS_AND_TWEAKS_GUIDE).toContain("## Review comments");
    expect(COMMENTS_AND_TWEAKS_GUIDE).toContain("## Tweaks");
    expect(COMMENTS_AND_TWEAKS_GUIDE.indexOf("## Review comments")).toBeLessThan(
      COMMENTS_AND_TWEAKS_GUIDE.indexOf("## Tweaks"),
    );
  });

  test("documents the EDITMODE and TWEAK-SCHEMA markers in matched pairs", () => {
    for (const marker of ["EDITMODE", "TWEAK-SCHEMA"]) {
      expect(COMMENTS_AND_TWEAKS_GUIDE).toContain(`/*${marker}-BEGIN*/`);
      expect(COMMENTS_AND_TWEAKS_GUIDE).toContain(`/*${marker}-END*/`);
    }
  });

  test("the example default block is valid flat JSON", () => {
    const match = /\/\*EDITMODE-BEGIN\*\/([\s\S]*?)\/\*EDITMODE-END\*\//u.exec(
      COMMENTS_AND_TWEAKS_GUIDE,
    );
    expect(match).not.toBeNull();
    const values = JSON.parse(match![1]) as Record<string, unknown>;
    expect(values).toEqual({ accentColor: "#2563eb", radius: 12, compact: false });
  });

  test("the example schema is valid JSON naming a known kind", () => {
    const match = /\/\*TWEAK-SCHEMA-BEGIN\*\/([\s\S]*?)\/\*TWEAK-SCHEMA-END\*\//u.exec(
      COMMENTS_AND_TWEAKS_GUIDE,
    );
    const schema = JSON.parse(match![1]) as Record<string, { kind: string }>;
    expect(schema.radius.kind).toBe("number");
  });

  test("names the tools and the event the tweaks flow depends on", () => {
    for (const name of [
      "list_design_comments",
      "resolve_design_comment",
      "update_design_artifact",
      "read_design_tweaks",
      "amble-tweaks",
      "--tweak-",
    ]) {
      expect(COMMENTS_AND_TWEAKS_GUIDE).toContain(name);
    }
  });

  test("has no carriage returns", () => {
    expect(COMMENTS_AND_TWEAKS_GUIDE).not.toContain("\r");
  });
});
