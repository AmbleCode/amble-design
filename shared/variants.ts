import type { DesignArtifact } from "./design";

/**
 * Variants are ordinary designs with an optional `variantOf` pointing at the design they were
 * branched from. Nothing else about storage, revisions or undo is special.
 */
export const VARIANT_ERROR = "LYRE_DESIGN_VARIANT_INVALID";
/** The most designs the compare view shows at once. */
export const VARIANT_COMPARE_MAX = 4;

export interface VariantGroup {
  /** The original. When its variants outlive it (it was deleted) the group has no base. */
  base: DesignArtifact | null;
  /** Variants of the original, in gallery order. */
  variants: DesignArtifact[];
  /** The design the group was asked for. */
  current: DesignArtifact;
}

/**
 * The family a design belongs to, or null when it is neither a variant nor has variants. A variant
 * whose original was deleted still groups with its siblings, with `base` null.
 */
export function variantGroupOf(
  artifacts: readonly DesignArtifact[],
  artifactId: string,
): VariantGroup | null {
  const current = artifacts.find((artifact) => artifact.id === artifactId);
  if (!current) return null;
  const rootId = current.variantOf ?? current.id;
  const variants = artifacts.filter((artifact) => artifact.variantOf === rootId);
  if (variants.length === 0) return null;
  const base = artifacts.find((artifact) => artifact.id === rootId) ?? null;
  return { base, variants, current };
}

/** What the compare view shows: the group, original first, at most VARIANT_COMPARE_MAX. */
export function compareIds(group: VariantGroup): string[] {
  const all = group.base ? [group.base, ...group.variants] : group.variants;
  return all.slice(0, VARIANT_COMPARE_MAX).map((artifact) => artifact.id);
}

/** Short text for a gallery card: which design this is a variant of. */
export function variantLabel(
  artifacts: readonly DesignArtifact[],
  artifact: DesignArtifact,
): string | null {
  if (!artifact.variantOf) return null;
  return artifacts.find((candidate) => candidate.id === artifact.variantOf)?.title ?? null;
}
