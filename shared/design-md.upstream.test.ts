/**
 * Inherited from Open CoDesign (OpenCoworkAI/open-codesign):
 * packages/shared/src/design-md.test.ts at commit 88aaf2aac5741b3b2da0d27fce79a6baa46dde15.
 * Copyright (c) 2026 OpenCoworkAI Contributors. MIT License; full text in
 * ../LICENSE-open-codesign. See docs/test-inheritance.md.
 *
 * Adapted: Amble's `validateDesignMd` (./design-md) is original code that returns
 * `{ ok, findings, summary }` with stable codes. The `VALID_DESIGN_MD` document and the invalid
 * variants are kept; each expectation is the same verdict in Amble's shape. Where Amble is more
 * lenient (a duplicate section is a warning) the test asserts Amble's severity. The upstream
 * parse / serialize / prompt-format cases have no Amble counterpart and are not copied.
 */
import { describe, expect, it } from "vitest";
import { validateDesignMd } from "./design-md";

const VALID_DESIGN_MD = `---
version: alpha
name: Heritage
description: Premium editorial product surface
colors:
  primary: "#1A1C1E"
  secondary: "#6C7278"
  tertiary: "#B8422E"
typography:
  h1:
    fontFamily: Public Sans
    fontSize: 48px
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: -0.02em
rounded:
  sm: 4px
  md: 8px
spacing:
  sm: 8px
  md: 16px
components:
  button-primary:
    backgroundColor: "{colors.tertiary}"
    textColor: "#ffffff"
    typography: "{typography.h1}"
    rounded: "{rounded.sm}"
    padding: 12px
---

## Overview

Architectural minimalism meets journalistic gravitas.

## Colors

The palette is rooted in high-contrast neutrals.

## Typography

Public Sans carries both display and body copy.

## Layout

Use a fixed max-width grid with generous section rhythm.

## Elevation & Depth

Depth is achieved through tonal layers.

## Shapes

Small radii keep the interface precise.

## Components

Buttons are direct and editorial.

## Do's and Don'ts

Do use restraint. Don't use decorative gradients.
`;

const errors = (raw: string) => validateDesignMd(raw).findings.filter((f) => f.severity === "error");

describe("validateDesignMd (upstream cases)", () => {
  it("accepts the Google README-style format and lists its sections", () => {
    const result = validateDesignMd(VALID_DESIGN_MD);
    expect(result.ok).toBe(true);
    expect(errors(VALID_DESIGN_MD)).toEqual([]);
    expect(result.summary.hasFrontmatter).toBe(true);
    expect(result.summary.sections).toEqual([
      "Overview",
      "Colors",
      "Typography",
      "Layout",
      "Elevation & Depth",
      "Shapes",
      "Components",
      "Do's and Don'ts",
    ]);
  });

  it("rejects an invalid colour value", () => {
    const result = validateDesignMd(VALID_DESIGN_MD.replace('"#1A1C1E"', '"oklch(0.4 0 0)"'));
    expect(result.ok).toBe(false);
    expect(result.findings).toContainEqual(
      expect.objectContaining({ severity: "error", path: "frontmatter.colors.primary" }),
    );
  });

  it("flags a duplicate known section (a warning in Amble; upstream made it an error)", () => {
    const result = validateDesignMd(`${VALID_DESIGN_MD}\n\n## Colors\n\nSecond colors section.`);
    expect(result.findings).toContainEqual(
      expect.objectContaining({
        severity: "warning",
        code: "section.duplicate",
        path: "section.Colors",
      }),
    );
  });

  it("rejects oversized YAML frontmatter instead of truncating token data", () => {
    const oversized = `---\nname: Huge\ncolors:\n  primary: "#111111"\ndescription: "${"x".repeat(70_000)}"\n---\n\n## Overview\n\nToo large.`;
    const result = validateDesignMd(oversized);
    expect(result.ok).toBe(false);
    expect(result.findings).toContainEqual(
      expect.objectContaining({ severity: "error", path: "frontmatter" }),
    );
  });

  it("rejects numeric component values instead of treating them as token strings", () => {
    const result = validateDesignMd(VALID_DESIGN_MD.replace("padding: 12px", "padding: 12"));
    expect(result.findings).toContainEqual(
      expect.objectContaining({
        severity: "error",
        path: "frontmatter.components.button-primary.padding",
      }),
    );
  });

  it("keeps unknown markdown sections without errors", () => {
    const withUnknown = `${VALID_DESIGN_MD}\n\n## Voice\n\nWarm, exact, and quiet.`;
    expect(errors(withUnknown)).toEqual([]);
    expect(validateDesignMd(withUnknown).summary.sections.at(-1)).toBe("Voice");
  });
});
