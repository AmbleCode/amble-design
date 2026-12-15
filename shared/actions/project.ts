import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import { designArtifactIdSchema } from "../design";
import { designFilePathSchema } from "./files";
import { designScopeSchema, expectedRevision } from "./scope";

/** Designs as ordinary files in the project folder, and a design system read from its styles. */

const designFolder = designScopeSchema
  .extend({ artifactId: designArtifactIdSchema, folder: designFilePathSchema.optional() })
  .strict();

const folderResult = z
  .strictObject({ folder: z.string(), files: z.array(z.string()), skipped: z.array(z.string()) })
  .strict();

export const saveDesignToProject = defineRpc({
  name: "save_design_to_project",
  input: designFolder,
  output: folderResult,
  agent: {
    title: "Save a design into the project folder",
    description:
      "Write one design (index.html and its supporting files) into a folder of this project as ordinary files. Without `folder` it uses the folder this design was saved to before, or designs/<title>. A folder holding anything else is refused. Saving again overwrites the files saved there.",
  },
});

export const loadDesignFromProject = defineRpc({
  name: "load_design_from_project",
  input: designFolder.extend({ expectedRevision }).strict(),
  output: folderResult,
  agent: {
    title: "Load a design from the project folder",
    description:
      "Read a saved design folder back after its files were edited: index.html becomes a new revision (with expectedRevision from the last listing) and the other files are added or replaced. No stored file is removed.",
  },
});

export const projectDesignSystemSchema = z
  .strictObject({
    folder: z.string(),
    summary: z.string(),
    sourceFiles: z.array(z.string()),
    colors: z.array(z.string()),
    fonts: z.array(z.string()),
    spacing: z.array(z.string()),
    radius: z.array(z.string()),
    shadows: z.array(z.string()),
    extractedAt: z.string(),
  })
  .strict();
export type ProjectDesignSystem = z.infer<typeof projectDesignSystemSchema>;

export const linkProjectDesignSystem = defineRpc({
  name: "link_project_design_system",
  input: designScopeSchema.extend({ folder: designFilePathSchema.optional() }).strict(),
  output: projectDesignSystemSchema,
  agent: {
    title: "Link the project's design system",
    description:
      "Read colours, fonts, spacing, radius and shadows from the style and theme files of this project (or of `folder` inside it) and keep them for this workspace. read_design_memory returns them as `designSystem`.",
  },
});

export const unlinkProjectDesignSystem = defineRpc({
  name: "unlink_project_design_system",
  input: designScopeSchema,
  output: z.strictObject({ unlinked: z.boolean() }).strict(),
  agent: {
    title: "Unlink the project's design system",
    description: "Forget the design system read from the project files. No project file changes.",
  },
});

export const projectOperationNames = [
  saveDesignToProject.name,
  loadDesignFromProject.name,
  linkProjectDesignSystem.name,
  unlinkProjectDesignSystem.name,
] as const;
