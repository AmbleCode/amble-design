import { describe, expect, test } from "vitest";
import {
  DESIGN_MAX_DOCUMENT_BYTES,
  designArtifactSchema,
  designByteLength,
  designSlug,
  designSnapshotSchema,
  sortDesignArtifacts,
  type DesignArtifact,
} from "./design";
import { DESIGN_GUIDE } from "./guide";
import { DESIGN_TEMPLATES } from "./templates";

function artifact(overrides: Partial<DesignArtifact> = {}): DesignArtifact {
  return {
    id: "sample",
    title: "Sample",
    kind: "page",
    revision: 1,
    bytes: 10,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe("designSlug", () => {
  test("derives a stable id from a title", () => {
    expect(designSlug("Quarterly review")).toBe("quarterly-review");
    expect(designSlug("  Café  menu  ")).toBe("cafe-menu");
    expect(designSlug("!!!")).toBe("design");
  });

  test("avoids ids that are already taken", () => {
    expect(designSlug("Launch", ["launch"])).toBe("launch-2");
    expect(designSlug("Launch", ["launch", "launch-2"])).toBe("launch-3");
  });
});

describe("schemas", () => {
  test("rejects ids that cannot be used as a stored name", () => {
    expect(designArtifactSchema.safeParse(artifact({ id: "Launch Page" })).success).toBe(false);
    expect(designArtifactSchema.safeParse(artifact({ id: "../escape" })).success).toBe(false);
    expect(designArtifactSchema.safeParse(artifact()).success).toBe(true);
  });

  test("rejects a document over the byte budget", () => {
    const oversized = "x".repeat(DESIGN_MAX_DOCUMENT_BYTES + 1);
    expect(designByteLength(oversized)).toBeGreaterThan(DESIGN_MAX_DOCUMENT_BYTES);
    expect(
      designArtifactSchema.safeParse(artifact({ bytes: DESIGN_MAX_DOCUMENT_BYTES + 1 })).success,
    ).toBe(false);
  });

  test("parses a snapshot with undo state", () => {
    const parsed = designSnapshotSchema.parse({
      revision: 4,
      artifacts: [artifact()],
      canUndo: true,
      canRedo: false,
    });
    expect(parsed.artifacts).toHaveLength(1);
  });
});

describe("sortDesignArtifacts", () => {
  test("puts the newest design first and stays stable on ties", () => {
    const order = sortDesignArtifacts([
      artifact({ id: "b", updatedAt: 5 }),
      artifact({ id: "a", updatedAt: 5 }),
      artifact({ id: "c", updatedAt: 9 }),
    ]).map((entry) => entry.id);
    expect(order).toEqual(["c", "a", "b"]);
  });
});

describe("starter templates", () => {
  test("every template fits the document budget and declares its kind", () => {
    expect(DESIGN_TEMPLATES.length).toBeGreaterThan(2);
    for (const template of DESIGN_TEMPLATES) {
      expect(template.html).toContain("<!doctype html>");
      expect(template.label.length).toBeGreaterThan(0);
      expect(designByteLength(template.html)).toBeLessThan(DESIGN_MAX_DOCUMENT_BYTES);
      expect(["page", "deck", "one-pager", "ui-kit"]).toContain(template.kind);
    }
  });

  test("templates use real copy instead of placeholder text", () => {
    for (const template of DESIGN_TEMPLATES) {
      expect(template.html.toLowerCase()).not.toContain("lorem ipsum");
    }
  });
});

describe("design guide", () => {
  test("covers the workflow, the authoring rules and the checks", () => {
    expect(DESIGN_GUIDE).toContain("list_design_artifacts");
    expect(DESIGN_GUIDE).toContain("expectedRevision");
    expect(DESIGN_GUIDE).toContain("contrast");
    expect(DESIGN_GUIDE).toContain("prefers-reduced-motion");
  });
});
