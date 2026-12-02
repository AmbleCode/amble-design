/**
 * Stream C: revisions, duplicate, reorder and deck notes. Contracts are added only, never changed;
 * every mutation takes the snapshot revision as `expectedRevision`.
 */
import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import {
  designArtifactIdSchema,
  designRevisionDocumentSchema,
  designRevisionListSchema,
  designStateSchema,
  designTitleSchema,
  DESIGN_MAX_ARTIFACTS,
} from "../design";
import { DECK_MAX_NOTES_CHARS } from "../deck";
import { designScopeSchema, expectedRevision } from "./scope";

const artifactRevision = z.number().int().min(1);

export const listDesignRevisions = defineRpc({
  name: "list_design_revisions",
  input: designScopeSchema.extend({ artifactId: designArtifactIdSchema }).strict(),
  output: designRevisionListSchema,
  agent: {
    title: "List design revisions",
    description:
      "List the stored revisions of one design, newest first: revision number, time, size, how it was made (create, edit, restore, import, duplicate) and which one is current. The store keeps about 40 per design. Use snapshotRevision as expectedRevision when you restore.",
  },
});

export const readDesignRevision = defineRpc({
  name: "read_design_revision",
  input: designScopeSchema
    .extend({ artifactId: designArtifactIdSchema, revision: artifactRevision })
    .strict(),
  output: designRevisionDocumentSchema,
  agent: {
    title: "Read a design revision",
    description:
      "Read the stored HTML of one earlier revision of a design, to compare it with the current source or to recover something. Read-only.",
  },
});

export const restoreDesignRevision = defineRpc({
  name: "restore_design_revision",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      revision: artifactRevision,
      expectedRevision,
    })
    .strict(),
  output: designStateSchema,
  agent: {
    title: "Restore a design revision",
    description:
      "Make an earlier revision's content the design's newest revision. Nothing is deleted: the restore is a new revision, the older ones stay, and shared undo steps back over it. Supply the snapshot revision from list_design_revisions. A revision conflict means the design changed; read it again.",
  },
});

export const duplicateDesignArtifact = defineRpc({
  name: "duplicate_design_artifact",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      title: designTitleSchema.optional(),
      expectedRevision,
    })
    .strict(),
  output: designStateSchema,
  agent: {
    title: "Duplicate a design artifact",
    description:
      "Copy a design's current HTML into a new design of the same kind. The title defaults to the original title plus ' copy'. The new design starts at revision 1 and is returned as the document. Supply the snapshot revision.",
  },
});

export const reorderDesignArtifacts = defineRpc({
  name: "reorder_design_artifacts",
  input: designScopeSchema
    .extend({
      artifactIds: z.array(designArtifactIdSchema).min(1).max(DESIGN_MAX_ARTIFACTS),
      expectedRevision,
    })
    .strict(),
  output: designStateSchema,
  agent: {
    title: "Reorder design artifacts",
    description:
      "Set the gallery order by listing artifact ids first to last. Designs not listed follow in their current order. The order is saved with the workspace and shows in list_design_artifacts. Supply the snapshot revision.",
  },
});

export const getDesignSlideNotes = defineRpc({
  name: "get_design_slide_notes",
  input: designScopeSchema.extend({ artifactId: designArtifactIdSchema }).strict(),
  output: z
    .strictObject({
      artifactId: designArtifactIdSchema,
      revision: artifactRevision,
      slides: z
        .array(
          z.strictObject({
            index: z.number().int().min(0),
            title: z.string().max(120),
            notes: z.string().max(DECK_MAX_NOTES_CHARS),
          }),
        )
        .max(200),
    })
    .strict(),
  agent: {
    title: "Read deck slides and speaker notes",
    description:
      "List the slides of a deck design with their titles and speaker notes. Slides are the elements with class slide, deck-slide, ppt-slide or slide-frame, else the top-level section elements. Notes come from a data-notes attribute, an aside class notes inside the slide, or a speaker-notes JSON script.",
  },
});

export const setDesignSlideNotes = defineRpc({
  name: "set_design_slide_notes",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      slide: z.number().int().min(0).max(199),
      notes: z.string().max(DECK_MAX_NOTES_CHARS),
      expectedRevision,
    })
    .strict(),
  output: designStateSchema,
  agent: {
    title: "Set a slide's speaker notes",
    description:
      "Set the speaker notes of one slide (zero-based) in a deck design; an empty string clears them. Only the notes change and the result is a new revision. Fails with LYRE_DESIGN_NOTES_UNSAFE if the markup cannot take the note safely, in which case rewrite the deck with update_design_artifact.",
  },
});

export const streamCOperationNames = [
  listDesignRevisions.name,
  readDesignRevision.name,
  restoreDesignRevision.name,
  duplicateDesignArtifact.name,
  reorderDesignArtifacts.name,
  getDesignSlideNotes.name,
  setDesignSlideNotes.name,
] as const;
