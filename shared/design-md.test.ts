import { describe, expect, test } from "vitest";
import { DESIGN_MD_MAX_CHARS, parseFrontmatterYaml, validateDesignMd } from "./design-md";

const SECTIONS = [
  "Visual Theme & Atmosphere",
  "Color Palette & Roles",
  "Typography Rules",
  "Layout & Spacing",
  "Component Stylings",
  "Motion & Interaction",
  "Accessibility",
  "Do's and Don'ts",
]
  .map(
    (heading) =>
      `## ${heading}\n\nUse the warm parchment canvas #f5f4ed with terracotta #c96442 as the only accent.\n`,
  )
  .join("\n");

const PROSE = `# Design System Inspired by Example\n\n> Category: Test\n\n${SECTIONS}`;

const GOOGLE_STYLE = `---
version: "1.0"
name: Heritage
description: A calm editorial system.
colors:
  primary: "#1a1c1e"
  accent: "#c96442"
typography:
  body:
    fontFamily: Public Sans
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
rounded:
  sm: 4px
  md: 8px
spacing:
  base: 8px
  gutter: 24
components:
  button:
    backgroundColor: "#c96442"
    textColor: "#ffffff"
---

# Heritage

## Overview

Quiet and literate. Accent #c96442.

## Colors

Primary #1a1c1e.
`;

describe("validateDesignMd", () => {
  test("accepts a prose style document", () => {
    const result = validateDesignMd(PROSE);
    expect(result.ok).toBe(true);
    expect(result.summary.title).toBe("Design System Inspired by Example");
    expect(result.summary.sections).toHaveLength(8);
    expect(result.summary.hasFrontmatter).toBe(false);
    expect(result.findings.filter((item) => item.severity !== "info")).toEqual([]);
  });

  test("accepts Google style frontmatter and reads its tokens", () => {
    const result = validateDesignMd(GOOGLE_STYLE);
    expect(result.ok).toBe(true);
    expect(result.summary.hasFrontmatter).toBe(true);
    expect(result.findings.some((item) => item.severity === "error")).toBe(false);
    expect(result.findings.find((item) => item.code === "sections.few")).toBeTruthy();
  });

  test("reports frontmatter errors with paths and lines", () => {
    const bad = GOOGLE_STYLE.replace('primary: "#1a1c1e"', "primary: blue")
      .replace("fontSize: 16px", "fontSize: big")
      .replace("fontWeight: 400", "fontWeight: bold")
      .replace("name: Heritage\n", "")
      .replace("md: 8px", "md: 8")
      .replace("textColor:", "textColour:");
    const result = validateDesignMd(bad);
    expect(result.ok).toBe(false);
    const byCode = new Map(result.findings.map((item) => [item.code + ":" + item.path, item]));
    expect(byCode.get("frontmatter.name-missing:frontmatter.name")?.severity).toBe("error");
    expect(byCode.get("frontmatter.color-value:frontmatter.colors.primary")?.line).toBeGreaterThan(
      1,
    );
    expect(byCode.get("frontmatter.dimension:frontmatter.typography.body.fontSize")).toBeTruthy();
    expect(
      byCode.get("frontmatter.font-weight:frontmatter.typography.body.fontWeight"),
    ).toBeTruthy();
    expect(byCode.get("frontmatter.dimension:frontmatter.rounded.md")).toBeTruthy();
    expect(
      byCode.get("frontmatter.component-extension:frontmatter.components.button.textColour")
        ?.severity,
    ).toBe("warning");
  });

  test("flags unterminated frontmatter, empty text, oversize text and active content", () => {
    expect(validateDesignMd("---\nname: x\n# Title").findings.map((item) => item.code)).toContain(
      "frontmatter.unterminated",
    );
    expect(validateDesignMd("   \n").findings[0].code).toBe("document.empty");
    const huge = validateDesignMd("a".repeat(DESIGN_MD_MAX_CHARS + 1));
    expect(huge.ok).toBe(false);
    expect(huge.findings[0].code).toBe("document.too-large");
    const active = validateDesignMd(
      `${PROSE}\n<script>alert(1)</script>\n[x](javascript:alert(1))`,
    );
    expect(active.ok).toBe(false);
    expect(
      active.findings.filter((item) => item.code === "content.active").map((item) => item.line),
    ).toHaveLength(2);
  });

  test("warns about thin, duplicated and empty sections, placeholders and missing colours", () => {
    const result = validateDesignMd(
      "# Thin\n\n## Colors\n\n## Colors\n\nTODO fill in\n\n#### Deep\n\ntext\n",
    );
    const codes = result.findings.map((item) => item.code);
    expect(result.ok).toBe(true);
    expect(codes).toContain("sections.few");
    expect(codes).toContain("section.duplicate");
    expect(codes).toContain("section.empty");
    expect(codes).toContain("content.placeholder");
    expect(codes).toContain("colors.none");
    expect(codes).toContain("heading.skip");
    expect(codes).toContain("topic.missing");
    expect(validateDesignMd("# T\n\nBody only.").findings.map((item) => item.code)).toContain(
      "sections.none",
    );
    expect(validateDesignMd("# T\n\nBody only.").ok).toBe(false);
  });

  test("ignores headings inside code fences and normalises CRLF and a BOM", () => {
    const result = validateDesignMd(
      `﻿# T\r\n\r\n## Colors\r\n\r\n\`\`\`\r\n## Fake\r\n\`\`\`\r\n#fff\r\n`,
    );
    expect(result.summary.sections).toEqual(["Colors"]);
  });

  test("sorts errors before warnings before info and caps the list", () => {
    const many = Array.from({ length: 400 }, (_, index) => `TODO item ${index}`).join("\n");
    const result = validateDesignMd(`<script>x</script>\n# T\n\n## A\n\n${many}\n`);
    expect(result.findings.length).toBeLessThanOrEqual(200);
    expect(result.findings[0].severity).toBe("error");
    expect(result.summary.warnings).toBeGreaterThan(200);
  });
});

describe("parseFrontmatterYaml", () => {
  test("reads maps, lists, scalars, comments and block scalars", () => {
    const { value, problems } = parseFrontmatterYaml(
      [
        "name: 'It''s'   # comment",
        'quoted: "a: b # not comment"',
        "n: 12",
        "f: 1.5",
        "t: true",
        "nothing:",
        "list:",
        "  - one",
        "  - 2",
        "nested:",
        "  deep:",
        "    key: v",
        "text: |",
        "  line one",
        "  line two",
      ].join("\n"),
    );
    expect(problems).toEqual([]);
    expect(value).toEqual({
      name: "It's",
      quoted: "a: b # not comment",
      n: 12,
      f: 1.5,
      t: true,
      nothing: null,
      list: ["one", 2],
      nested: { deep: { key: "v" } },
      text: "line one\nline two",
    });
  });

  test("reports what it cannot represent", () => {
    const { problems } = parseFrontmatterYaml(
      "a: { b: 1 }\nc: 1\nc: 2\n   bad indent\nno colon here",
    );
    expect(problems.map((item) => item.message).join(" | ")).toMatch(/Inline/u);
    expect(problems.map((item) => item.message).join(" | ")).toMatch(/Duplicate/u);
  });
});
