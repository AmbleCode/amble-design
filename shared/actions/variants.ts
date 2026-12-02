import { defineRpc } from "@amble/plugin";
import { designArtifactIdSchema, designStateSchema, designTitleSchema } from "../design";
import { designScopeSchema, expectedRevision } from "./scope";

/**
 * Variants: branch a design to explore another direction, compare them, and accept one. A variant
 * is an ordinary design (own revisions, own undo steps) that remembers which design it came from.
 */
export const createDesignVariant = defineRpc({
  name: "create_design_variant",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      title: designTitleSchema.optional(),
      expectedRevision,
    })
    .strict(),
  output: designStateSchema,
  agent: {
    title: "Create a design variant",
    description:
      "Branch a design into a variant to try another direction without touching the original. The variant starts as a copy of the current HTML, is linked to the original (a variant of a variant links to the same original) and is returned as the document. Then edit the variant with update_design_artifact or patch_design_elements. People compare variants side by side in the panel's Variants tab. Supply the snapshot revision.",
  },
});

export const adoptDesignVariant = defineRpc({
  name: "adopt_design_variant",
  input: designScopeSchema
    .extend({
      /** The variant whose HTML should become the original's newest revision. */
      artifactId: designArtifactIdSchema,
      expectedRevision,
    })
    .strict(),
  output: designStateSchema,
  agent: {
    title: "Use a variant as the original",
    description:
      "Accept a variant: its current HTML becomes a new revision of the original design it was branched from (undo steps back over it). The variant itself is kept; delete it with delete_design_artifact if it is no longer needed. Fails when the design is not a variant or its original no longer exists. Supply the snapshot revision.",
  },
});

export const variantOperationNames = [createDesignVariant.name, adoptDesignVariant.name] as const;
