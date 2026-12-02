import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import {
  designArtifactIdSchema,
  designDocumentSchema,
  designKindSchema,
  designSnapshotSchema,
  designStateSchema,
  designTitleSchema,
} from "../design";
import { designScopeSchema, documentHtml, expectedRevision } from "./scope";

export const listDesignArtifacts = defineRpc({
  name: "list_design_artifacts",
  input: designScopeSchema,
  output: designSnapshotSchema,
  agent: {
    title: "List design artifacts",
    description:
      "Read this workspace's Amble Design artifacts: the snapshot revision, each artifact's id, title, kind, revision and size, and whether undo or redo is available. Use the snapshot revision for create, update, rename and delete.",
  },
});

export const readDesignArtifact = defineRpc({
  name: "read_design_artifact",
  input: designScopeSchema.extend({ artifactId: designArtifactIdSchema }).strict(),
  output: designDocumentSchema,
  agent: {
    title: "Read a design artifact",
    description:
      "Read one artifact's stored HTML and metadata. Returns the exact source the panel previews. Edit from this source and pass the artifact revision back when you update it.",
  },
});

export const createDesignArtifact = defineRpc({
  name: "create_design_artifact",
  input: designScopeSchema
    .extend({
      title: designTitleSchema,
      kind: designKindSchema,
      html: documentHtml,
      expectedRevision,
    })
    .strict(),
  output: designStateSchema,
  agent: {
    title: "Create a design artifact",
    description:
      "Create one self-contained HTML design in this workspace. Call get_design_guide first, then pass the snapshot revision from list_design_artifacts. The stored id is derived from the title and returned in the document. A revision conflict means the panel changed the project; read it again before retrying.",
  },
});

export const updateDesignArtifact = defineRpc({
  name: "update_design_artifact",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      html: documentHtml,
      expectedRevision,
    })
    .strict(),
  output: designStateSchema,
  agent: {
    title: "Update a design artifact",
    description:
      "Replace one artifact's HTML with the complete new document. Supply the snapshot revision and read the artifact first. The previous content stays in the shared undo history, so never append partial fragments. On a revision conflict, read the project again.",
  },
});

export const renameDesignArtifact = defineRpc({
  name: "rename_design_artifact",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      title: designTitleSchema,
      expectedRevision,
    })
    .strict(),
  output: designStateSchema,
  agent: {
    title: "Rename a design artifact",
    description:
      "Change one artifact's display title. The artifact id and stored HTML do not change. Supply the current snapshot revision.",
  },
});

export const deleteDesignArtifact = defineRpc({
  name: "delete_design_artifact",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      expectedRevision,
    })
    .strict(),
  output: designStateSchema,
  agent: {
    title: "Delete a design artifact",
    description:
      "Remove one artifact from this workspace. The undo history can restore it while the state is retained; deleting is still a real removal, so confirm the person asked for it. Supply the current snapshot revision.",
  },
});

export const undoDesignEdit = defineRpc({
  name: "undo_design_edit",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema.nullable(),
      expectedRevision,
    })
    .strict(),
  output: designStateSchema,
  agent: {
    title: "Undo the last design change",
    description:
      "Step back one shared design change. Panel edits and agent edits use the same history. Pass the artifact currently open in the panel, or null, so the response can include its restored document. Supply the current snapshot revision.",
  },
});

export const redoDesignEdit = defineRpc({
  name: "redo_design_edit",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema.nullable(),
      expectedRevision,
    })
    .strict(),
  output: designStateSchema,
  agent: {
    title: "Redo the next design change",
    description:
      "Step forward one undone design change in the shared history. Pass the artifact currently open in the panel, or null. Supply the current snapshot revision.",
  },
});

export const importDesignMarkup = defineRpc({
  name: "import_design_markup",
  input: designScopeSchema
    .extend({
      markup: z.string().min(1).max(4_000_000),
      artifactId: designArtifactIdSchema.nullable(),
      expectedRevision,
    })
    .strict(),
  output: z
    .strictObject({
      state: designStateSchema,
      imported: z
        .array(
          z
            .strictObject({
              artifactId: designArtifactIdSchema,
              title: designTitleSchema,
              action: z.enum(["created", "updated"]),
            })
            .strict(),
        )
        .max(20),
      text: z.string().max(20_000),
    })
    .strict(),
  agent: {
    title: "Import artifact markup",
    description:
      "Import pasted `<artifact identifier type title>` blocks, or one bare HTML document, as designs in this workspace. Use it to bring work from another design tool into Amble Design. With one block and an artifactId, that artifact is updated instead of creating a new one. Returns the new snapshot, each imported artifact and text outside the blocks. Supply the current snapshot revision.",
  },
});

export const artifactOperationNames = [
  listDesignArtifacts.name,
  readDesignArtifact.name,
  createDesignArtifact.name,
  updateDesignArtifact.name,
  renameDesignArtifact.name,
  deleteDesignArtifact.name,
  undoDesignEdit.name,
  redoDesignEdit.name,
  importDesignMarkup.name,
] as const;
