import { z } from "zod";

/** One self-contained design artifact stays well below this size in practice. */
export const DESIGN_MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;
export const DESIGN_MAX_DOCUMENT_CHARS = 2_000_000;
export const DESIGN_MAX_ARTIFACTS = 120;
export const DESIGN_MAX_HISTORY = 30;
export const DESIGN_RETAINED_REVISIONS = 40;
export const DESIGN_MAX_TITLE = 120;

const ARTIFACT_ID = /^[a-z0-9][a-z0-9-]{0,63}$/u;

export const designArtifactIdSchema = z
  .string()
  .regex(ARTIFACT_ID, "Use lowercase letters, digits and dashes.");

export const designKindSchema = z.enum(["page", "deck", "one-pager", "ui-kit"]);

export const designKindLabels: Record<DesignKind, string> = {
  page: "Page",
  deck: "Deck",
  "one-pager": "One-pager",
  "ui-kit": "UI kit",
};

export const designArtifactSchema = z.strictObject({
  id: designArtifactIdSchema,
  title: z.string().min(1).max(DESIGN_MAX_TITLE),
  kind: designKindSchema,
  revision: z.number().int().min(1),
  bytes: z.number().int().min(0).max(DESIGN_MAX_DOCUMENT_BYTES),
  createdAt: z.number().int().min(0),
  updatedAt: z.number().int().min(0),
  /**
   * Position in a hand-ordered gallery, lowest first. Absent until someone reorders: stored data
   * from before reordering has no order and keeps sorting newest first.
   */
  order: z.number().int().min(0).max(100_000).optional(),
  /**
   * Set on a variant: the id of the design it was branched from (always the original, never
   * another variant). Absent on every design that is not a variant, so stores from before variants
   * load unchanged. A variant is an ordinary design in every other way.
   */
  variantOf: designArtifactIdSchema.optional(),
});

export const designSnapshotSchema = z.strictObject({
  revision: z.number().int().min(1),
  artifacts: z.array(designArtifactSchema).max(DESIGN_MAX_ARTIFACTS),
  canUndo: z.boolean(),
  canRedo: z.boolean(),
});

export const designDocumentSchema = z.strictObject({
  artifact: designArtifactSchema,
  html: z.string().max(DESIGN_MAX_DOCUMENT_CHARS),
});

export const designStateSchema = z.strictObject({
  snapshot: designSnapshotSchema,
  document: designDocumentSchema.nullable(),
});

export const designTitleSchema = z.string().min(1).max(DESIGN_MAX_TITLE);

export type DesignKind = z.infer<typeof designKindSchema>;
export type DesignArtifact = z.infer<typeof designArtifactSchema>;
export type DesignSnapshot = z.infer<typeof designSnapshotSchema>;
export type DesignDocument = z.infer<typeof designDocumentSchema>;
export type DesignState = z.infer<typeof designStateSchema>;

export function designByteLength(html: string): number {
  return new TextEncoder().encode(html).byteLength;
}

/** Stable artifact id from a title, with a numeric suffix when the name is taken. */
export function designSlug(title: string, taken: readonly string[] = []): string {
  const base =
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/gu, "")
      .replace(/[^a-z0-9]+/gu, "-")
      .replace(/^-+|-+$/gu, "")
      .slice(0, 48) || "design";
  if (!taken.includes(base)) return base;
  for (let index = 2; index < 1000; index += 1) {
    const candidate = `${base.slice(0, 44)}-${index}`;
    if (!taken.includes(candidate)) return candidate;
  }
  return `${base.slice(0, 36)}-${Date.now().toString(36)}`;
}

/**
 * Gallery order. Artifacts nobody has placed by hand (no `order`) come first, newest first and
 * stable for equal timestamps so the panel order does not flicker; hand-ordered artifacts follow
 * by `order`. Existing stores have no `order`, so they keep the old newest-first behaviour, and a
 * design created after a reorder appears at the top until it is placed.
 */
export function sortDesignArtifacts(artifacts: readonly DesignArtifact[]): DesignArtifact[] {
  return [...artifacts].sort((left, right) => {
    const leftPlaced = left.order !== undefined;
    const rightPlaced = right.order !== undefined;
    if (leftPlaced !== rightPlaced) return leftPlaced ? 1 : -1;
    if (leftPlaced && rightPlaced && left.order !== right.order) {
      return (left.order as number) - (right.order as number);
    }
    return right.updatedAt - left.updatedAt || left.id.localeCompare(right.id);
  });
}

/** Give every artifact an explicit `order` that matches the given sequence. */
export function withDesignOrder(sequence: readonly DesignArtifact[]): DesignArtifact[] {
  return sequence.map((artifact, index) => ({ ...artifact, order: index }));
}

/** One stored revision of an artifact, as listed by the revision browser. */
export const designRevisionInfoSchema = z.strictObject({
  revision: z.number().int().min(1),
  /** Unix milliseconds when the revision was written. */
  at: z.number().int().min(0),
  bytes: z.number().int().min(0).max(DESIGN_MAX_DOCUMENT_BYTES),
  /** How the revision came to exist, when the store recorded it. */
  source: z.enum(["create", "edit", "restore", "import", "duplicate"]).optional(),
  /** For a restore: the revision whose content was copied. */
  from: z.number().int().min(1).optional(),
  current: z.boolean(),
});

export const designRevisionListSchema = z.strictObject({
  artifactId: designArtifactIdSchema,
  /** The snapshot revision to pass as expectedRevision to a restore. */
  snapshotRevision: z.number().int().min(1),
  currentRevision: z.number().int().min(1),
  /** How many revisions the store keeps per artifact. */
  retained: z.number().int().min(1),
  /** Newest first. */
  revisions: z.array(designRevisionInfoSchema).max(DESIGN_RETAINED_REVISIONS + 1),
});

export const designRevisionDocumentSchema = z.strictObject({
  artifactId: designArtifactIdSchema,
  info: designRevisionInfoSchema,
  html: z.string().max(DESIGN_MAX_DOCUMENT_CHARS),
});

export type DesignRevisionInfo = z.infer<typeof designRevisionInfoSchema>;
export type DesignRevisionList = z.infer<typeof designRevisionListSchema>;
export type DesignRevisionDocument = z.infer<typeof designRevisionDocumentSchema>;
