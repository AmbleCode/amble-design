import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import {
  COMMENT_MAX_NOTE,
  COMMENT_MAX_PER_DESIGN,
  commentSchema,
  commentTargetSchema,
  commentTextSchema,
} from "../comments";
import { designArtifactIdSchema, designStateSchema } from "../design";
import { TWEAK_KEY, TWEAK_MAX_KEYS, TWEAK_MAX_STRING } from "../tweaks";
import { designScopeSchema, expectedRevision } from "./scope";

/**
 * Stream B: comment mode and the tweaks panel.
 *
 * Comments live in the plugin data directory, one file per design, never in project files.
 * `expectedRevision` on a comment mutation is the comments revision returned by the last list or
 * mutation, not the design snapshot revision. Tweaks are values inside the design's own HTML, so
 * patching them goes through the normal update path and takes the design snapshot revision.
 */

const commentsStateSchema = z
  .strictObject({
    artifactId: designArtifactIdSchema,
    /** Pass this back as expectedRevision on the next comment mutation. */
    revision: z.number().int().min(1),
    comments: z.array(commentSchema).max(COMMENT_MAX_PER_DESIGN),
    /** The comment that was just added, when the call added one. */
    commentId: z.string().optional(),
  })
  .strict();

export const addDesignComment = defineRpc({
  name: "add_design_comment",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      text: commentTextSchema,
      target: commentTargetSchema.nullable().optional(),
      author: z.enum(["person", "agent"]).optional(),
      expectedRevision,
    })
    .strict(),
  output: commentsStateSchema,
  agent: {
    title: "Add a design comment",
    description:
      "Leave a review note on one design. Without a target it applies to the whole design. Pass the comments revision from list_design_comments in expectedRevision (1 when the design has none). Comments are review notes, not edits: they never change the design.",
  },
});

export const listDesignComments = defineRpc({
  name: "list_design_comments",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      status: z.enum(["open", "resolved", "all"]).optional(),
    })
    .strict(),
  output: commentsStateSchema,
  agent: {
    title: "List design comments",
    description:
      "Read the review comments people left on one design with comment mode: text, status, the element each points at (CSS selector, tag and a text snippet) and the design revision it was made on. Work through the open ones, edit the design with update_design_artifact, then call resolve_design_comment for each one you addressed. Returns the comments revision to use for the next mutation.",
  },
});

export const updateDesignComment = defineRpc({
  name: "update_design_comment",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      commentId: z.string().min(1).max(40),
      text: commentTextSchema,
      expectedRevision,
    })
    .strict(),
  output: commentsStateSchema,
});

export const resolveDesignComment = defineRpc({
  name: "resolve_design_comment",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      commentId: z.string().min(1).max(40),
      resolved: z.boolean().optional(),
      resolution: z.string().max(COMMENT_MAX_NOTE).optional(),
      expectedRevision,
    })
    .strict(),
  output: commentsStateSchema,
  agent: {
    title: "Resolve a design comment",
    description:
      "Mark one review comment resolved after you addressed it, with a short note of what changed. Pass resolved false to reopen it. Supply the comments revision from list_design_comments. This does not edit the design.",
  },
});

export const deleteDesignComment = defineRpc({
  name: "delete_design_comment",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      commentId: z.string().min(1).max(40),
      expectedRevision,
    })
    .strict(),
  output: commentsStateSchema,
});

const tweakValueSchema = z.union([
  z.string().max(TWEAK_MAX_STRING),
  z.number().finite(),
  z.boolean(),
]);

const tweakControlSchema = z
  .strictObject({
    key: z.string().regex(TWEAK_KEY),
    kind: z.enum(["color", "number", "enum", "boolean", "string"]),
    label: z.string().max(80),
    value: tweakValueSchema,
    min: z.number().finite().optional(),
    max: z.number().finite().optional(),
    step: z.number().finite().optional(),
    unit: z.string().max(8).optional(),
    options: z.array(z.string().max(TWEAK_MAX_STRING)).max(24).optional(),
  })
  .strict();

export const readDesignTweaks = defineRpc({
  name: "read_design_tweaks",
  input: designScopeSchema.extend({ artifactId: designArtifactIdSchema }).strict(),
  output: z
    .strictObject({
      artifactId: designArtifactIdSchema,
      revision: z.number().int().min(1),
      status: z.enum(["none", "invalid", "ok"]),
      reason: z.string().max(300).nullable(),
      tweaks: z.array(tweakControlSchema).max(TWEAK_MAX_KEYS),
    })
    .strict(),
  agent: {
    title: "Read a design's tweaks",
    description:
      "Read the adjustable values one design declares in its EDITMODE block: key, kind (color, number, enum, boolean, string), current value and allowed range or options. To change a value, edit the marker JSON in the HTML with update_design_artifact and keep the keys. The panel's Tweaks tab shows the same controls.",
  },
});

export const patchDesignTweaks = defineRpc({
  name: "patch_design_tweaks",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      values: z.record(z.string().max(64), tweakValueSchema),
      expectedRevision,
    })
    .strict(),
  output: designStateSchema,
});

export const streamBOperationNames = [
  addDesignComment.name,
  listDesignComments.name,
  resolveDesignComment.name,
  readDesignTweaks.name,
] as const;

/** Panel-only comment and tweak mutations. Not advertised to agents. */
export const streamBPanelOperationNames = [
  updateDesignComment.name,
  deleteDesignComment.name,
  patchDesignTweaks.name,
] as const;
