import {
  defineAttachmentSource,
  defineRpc,
  PluginAttachmentSearchPayloadSchema,
} from "@amble/plugin";
import { z } from "zod";
import { designKindLabels, type DesignArtifact } from "./design";
import { DESIGN_BRIEF } from "./guide";

/** Designs larger than this are attached by reference; the agent reads them with read_design_artifact. */
export const DESIGN_ATTACHMENT_INLINE_BYTES = 64 * 1024;
export const DESIGN_ATTACHMENT_MAX_ITEMS = 30;

// Composer-only: no `agent` field, so this is not advertised as an agent operation.
export const searchDesignAttachments = defineRpc({
  name: "search_design_attachments",
  input: z
    .strictObject({
      query: z.string().max(200),
      workspaceId: z.string().min(1).max(200),
    })
    .strict(),
  output: PluginAttachmentSearchPayloadSchema,
});

export const designAttachments = defineAttachmentSource({
  id: "designs",
  title: "Design",
  icon: "PenTool",
  pickerTitle: "Attach a design",
  searchPlaceholder: "Search this workspace's designs",
  search: searchDesignAttachments,
});

/**
 * An identifier for one artifact revision in one project workspace. It is not a network
 * address: nothing serves it, and it carries no credential. Opening the design still goes
 * through the selected computer's Amble Design panel and its owner authorization.
 */
export function designArtifactUrl(
  scope: { projectId: string; workspaceId: string },
  artifact: Pick<DesignArtifact, "id" | "revision">,
): string {
  const parts = [scope.projectId, scope.workspaceId, artifact.id].map(encodeURIComponent);
  return `amble-design://artifact/${parts.join("/")}?revision=${artifact.revision}`;
}

export function designAttachmentText(input: {
  url: string;
  artifact: DesignArtifact;
  html: string | null;
}): string {
  const { artifact, html, url } = input;
  return [
    DESIGN_BRIEF,
    "",
    `Design: ${artifact.title}`,
    `Kind: ${designKindLabels[artifact.kind]}`,
    `Artifact id: ${artifact.id} (revision ${artifact.revision})`,
    `Reference: ${url}`,
    html === null
      ? `The HTML (${artifact.bytes} bytes) is not inlined. Read it with read_design_artifact before editing.`
      : "Current HTML (read it again with read_design_artifact before editing, as it may have changed):",
    ...(html === null ? [] : ["```html", html, "```"]),
  ].join("\n");
}
