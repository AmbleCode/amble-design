import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import { designArtifactIdSchema } from "../design";
import { designScopeSchema } from "./scope";

export const EXPORT_FILE_FORMATS = ["html", "zip", "pdf", "png", "pptx", "markdown"] as const;

/**
 * The panel's exports for agents. The panel downloads bytes; an agent gets the path of the file
 * kept under the plugin data directory, so nothing is written into project files.
 */
export const exportDesignFile = defineRpc({
  name: "export_design_file",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      format: z.enum(EXPORT_FILE_FORMATS),
      /** PNG and PDF only. */
      viewport: z
        .strictObject({
          width: z.number().int().min(320).max(3_840),
          height: z.number().int().min(240).max(4_096),
        })
        .optional(),
      /** PowerPoint only: text, shapes and tables stay editable instead of one picture per slide. */
      editable: z.boolean().optional(),
    })
    .strict(),
  output: z
    .strictObject({
      format: z.enum(EXPORT_FILE_FORMATS),
      fileName: z.string().min(1).max(120),
      mediaType: z.string().max(120),
      bytes: z.number().int().min(1),
      /** Absolute path of the file on the computer that runs Amble. */
      path: z.string().max(1_000),
      warnings: z.array(z.string().max(400)).max(40).optional(),
    })
    .strict(),
  agent: {
    title: "Export a design to a file",
    description:
      "Export a saved design as one self-contained `html` file, a `zip` with its files, `pdf`, `png`, PowerPoint (`pptx`) or `markdown`. Returns the file's absolute path on the computer running Amble; nothing is written into the project, so copy the file if the person wants it there. PNG, PDF and PowerPoint need Google Chrome, Microsoft Edge, Chromium or Brave on that computer.",
  },
});

export const exportFileOperationNames = [exportDesignFile.name] as const;
