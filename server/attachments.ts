import type { PluginAttachmentSearchPayload } from "@amble/plugin";
import type { PluginHandlerContext } from "@amble/plugin/server";
import {
  DESIGN_ATTACHMENT_INLINE_BYTES,
  DESIGN_ATTACHMENT_MAX_ITEMS,
  designArtifactUrl,
  designAttachmentText,
} from "../shared/attachments";
import { designKindLabels } from "../shared/design";
import type { DesignService } from "./design-service";

/**
 * Composer search for one workspace. The project comes from the host's workspace record,
 * never the caller, and the design service re-checks that selection before every read.
 */
export async function searchDesignAttachments(
  service: Pick<DesignService, "snapshot" | "read">,
  input: { query: string; workspaceId: string },
  context: PluginHandlerContext,
): Promise<PluginAttachmentSearchPayload> {
  const workspace = await context.paseo.workspaces.ref(input.workspaceId).refresh();
  if (!workspace || workspace.id !== input.workspaceId) {
    throw new Error("LYRE_DESIGN_SCOPE_DENIED: Select an active workspace in this project.");
  }
  const scope = { projectId: workspace.projectId, workspaceId: input.workspaceId };
  const snapshot = await service.snapshot(scope, context);
  const needle = input.query.trim().toLowerCase();
  const matches = snapshot.artifacts
    .filter(
      (artifact) =>
        !needle ||
        `${artifact.title} ${artifact.id} ${designKindLabels[artifact.kind]}`
          .toLowerCase()
          .includes(needle),
    )
    .slice(0, DESIGN_ATTACHMENT_MAX_ITEMS);
  const items = [];
  for (const artifact of matches) {
    const html =
      artifact.bytes <= DESIGN_ATTACHMENT_INLINE_BYTES
        ? (await service.read(scope, context, artifact.id)).html
        : null;
    const url = designArtifactUrl(scope, artifact);
    items.push({
      id: artifact.id,
      identifier: designKindLabels[artifact.kind],
      title: artifact.title,
      subtitle: `Revision ${artifact.revision}${html === null ? " · Attached by reference" : ""}`,
      url,
      text: designAttachmentText({ url, artifact, html }),
      resourceType: "design-artifact",
    });
  }
  return { items };
}
