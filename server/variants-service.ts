import type { PluginHandlerContext } from "@amble/plugin/server";
import type { DesignState } from "../shared/design";
import { VARIANT_ERROR } from "../shared/variants";
import type { DesignScope, DesignService } from "./design-service";

/** Branch a design. The service marks the copy as a variant of the original. */
export function createVariant(
  service: Pick<DesignService, "duplicate">,
  scope: DesignScope,
  context: PluginHandlerContext,
  input: { artifactId: string; title?: string; expectedRevision: number },
): Promise<DesignState> {
  return service.duplicate(scope, context, { ...input, variant: true });
}

/**
 * Make a variant's current HTML the original's newest revision, through the normal update path
 * (one revision, one undo step). The variant stays.
 */
export async function adoptVariant(
  service: Pick<DesignService, "read" | "snapshot" | "update">,
  scope: DesignScope,
  context: PluginHandlerContext,
  input: { artifactId: string; expectedRevision: number },
): Promise<DesignState> {
  const snapshot = await service.snapshot(scope, context);
  const variant = snapshot.artifacts.find((artifact) => artifact.id === input.artifactId);
  if (!variant) throw new Error(`LYRE_DESIGN_NOT_FOUND: No design "${input.artifactId}".`);
  if (!variant.variantOf) {
    throw new Error(`${VARIANT_ERROR}: "${variant.title}" is not a variant of another design.`);
  }
  const original = snapshot.artifacts.find((artifact) => artifact.id === variant.variantOf);
  if (!original) {
    throw new Error(
      `${VARIANT_ERROR}: The original design this was branched from no longer exists.`,
    );
  }
  const document = await service.read(scope, context, variant.id);
  return service.update(scope, context, {
    artifactId: original.id,
    html: document.html,
    expectedRevision: input.expectedRevision,
  });
}
