import type { DesignArtifact } from "../../shared/design";

/** How often a visible studio re-reads the snapshot to pick up agent edits. */
export const DESIGN_POLL_MS = 5_000;

/** True when two copies of one artifact's metadata differ in anything an edit can change. */
export function artifactChanged(left: DesignArtifact, right: DesignArtifact): boolean {
  return (
    left.revision !== right.revision ||
    left.updatedAt !== right.updatedAt ||
    left.title !== right.title ||
    left.bytes !== right.bytes ||
    left.kind !== right.kind
  );
}

/**
 * Ids whose cached document is older than the snapshot. `cached` returns the artifact of the
 * document currently held in the query cache, or undefined when none is cached.
 */
export function staleDocumentIds(
  artifacts: readonly DesignArtifact[],
  cached: (id: string) => DesignArtifact | undefined,
): string[] {
  const stale: string[] = [];
  for (const artifact of artifacts) {
    const held = cached(artifact.id);
    if (held && artifactChanged(artifact, held)) stale.push(artifact.id);
  }
  return stale;
}
