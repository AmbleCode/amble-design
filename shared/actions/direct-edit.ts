import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import { designArtifactIdSchema, designStateSchema } from "../design";
import { DIRECT_EDIT_MAX_OPS, directEditSchema } from "../direct-edit";
import { designScopeSchema, expectedRevision } from "./scope";

/**
 * Direct element edits. The panel's Edit mode and agents call the same RPC, so both produce the
 * same small revision in the shared history. See shared/direct-edit.ts for what an edit may do.
 */
export const patchDesignElements = defineRpc({
  name: "patch_design_elements",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      edits: z.array(directEditSchema).min(1).max(DIRECT_EDIT_MAX_OPS),
      expectedRevision,
    })
    .strict(),
  output: designStateSchema,
  agent: {
    title: "Edit elements of a design in place",
    description:
      "Change small things in one design without rewriting it: an element's text, a few inline styles (colour, background-color, font-size, font-weight, text-align, padding, margin, border-radius, opacity and similar), alt/title/aria-label/href/placeholder, or remove an element. Address each element by the CSS path from list_design_comments (a comment's target.selector) or from the panel, with its tag. Text edits may pass `from`, the text you expect to replace. The whole batch applies as one new revision or not at all; a path that cannot be found in the stored source (for example an element a script creates) is refused, so use update_design_artifact for structural changes. Pass the snapshot revision from list_design_artifacts as expectedRevision. Undo with undo_design_edit.",
  },
});

export const directEditOperationNames = [patchDesignElements.name] as const;
