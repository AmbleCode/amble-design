import type { PluginHandlerContext } from "@amble/plugin/server";
import type { DesignState } from "../shared/design";
import { applyDirectEdits, type DirectEdit } from "../shared/direct-edit";
import type { DesignScope, DesignService } from "./design-service";

/**
 * Apply direct element edits to a stored design through the normal update path, so the change is
 * one revision in the shared undo history and `expectedRevision` conflicts behave like every other
 * write. The edits are applied to the stored source; a refusal leaves the design untouched.
 */
export async function patchElements(
  service: Pick<DesignService, "read" | "update">,
  scope: DesignScope,
  context: PluginHandlerContext,
  input: { artifactId: string; edits: readonly DirectEdit[]; expectedRevision: number },
): Promise<DesignState> {
  const document = await service.read(scope, context, input.artifactId);
  const { html } = applyDirectEdits(document.html, input.edits);
  return service.update(scope, context, {
    artifactId: input.artifactId,
    html,
    expectedRevision: input.expectedRevision,
  });
}
