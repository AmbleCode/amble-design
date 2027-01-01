/** The words Amble Design puts in the chat box. Nothing here sends anything. */

export interface ReviewNote {
  id: string;
  text: string;
  tag: string;
  selector: string;
  sourcePath?: string;
}

/** A batch of pending comments, written out so the person can read them before sending. */
export function commentsRequest(notes: readonly ReviewNote[]): string {
  const count = notes.length === 1 ? "this comment" : `these ${notes.length} comments`;
  return [
    `Please revise the design for ${count}:`,
    "",
    ...notes.map((note, index) => {
      const file = note.sourcePath ? ` in ${note.sourcePath}` : "";
      const text = note.text.trim().replace(/\s*\n\s*/gu, " ");
      return `${index + 1}. ${text}\n   On <${note.tag}> ${note.selector}${file} (comment id ${note.id})`;
    }),
    "",
    "After saving, mark each comment you handled resolved with resolve_design_comment.",
  ].join("\n");
}

/** A request with the ids an agent needs: the revision to read before saving, and where it lives. */
export function designRequest(
  scope: { projectId: string; workspaceId: string },
  artifactId: string | null,
  request: string,
  systemId?: string,
): string {
  return [
    request || "Help me revise this Amble Design artifact. Ask what I want changed.",
    "",
    `Amble Design scope: projectId ${scope.projectId}, workspaceId ${scope.workspaceId}.`,
    ...(systemId
      ? [
          `This design shows the design system ${systemId}. Change it with read_design_system and write_design_system_file, not update_design_artifact, then run validate_design_system.`,
        ]
      : []),
    artifactId
      ? `Check list_design_files for input files kept with it (briefs, data, DESIGN.md). Read artifactId ${artifactId} with read_design_artifact. Get expectedRevision from list_design_artifacts before saving requested edits with update_design_artifact.`
      : "Use the Amble Design tools in this workspace to create a design.",
  ].join("\n");
}
