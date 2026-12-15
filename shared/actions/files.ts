import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import { designArtifactIdSchema } from "../design";
import { designScopeSchema } from "./scope";

/** The design's own page. It is revisioned by the artifact operations, never written here. */
export const DESIGN_ENTRY_PATH = "index.html";
export const DESIGN_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const DESIGN_FILES_MAX = 60;
export const DESIGN_FILES_MAX_BYTES = 40 * 1024 * 1024;

/** Relative, forward-slash paths of ordinary names; no traversal, hidden entries or drive letters. */
export const designFilePathSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[\p{L}\p{N}_][\p{L}\p{N}_ .@()-]*(\/[\p{L}\p{N}_][\p{L}\p{N}_ .@()-]*){0,5}$/u)
  .refine((value) => !value.split("/").some((part) => /[ .]$/u.test(part)), "Invalid file name");

export const designFileSchema = z
  .strictObject({
    path: z.string(),
    bytes: z.number().int().min(0),
    updatedAt: z.number().int().min(0),
    encoding: z.enum(["utf8", "base64"]),
  })
  .strict();
export type DesignFile = z.infer<typeof designFileSchema>;

const fileScope = designScopeSchema.extend({ artifactId: designArtifactIdSchema }).strict();

export const listDesignFiles = defineRpc({
  name: "list_design_files",
  input: fileScope,
  output: z.strictObject({ files: z.array(designFileSchema) }).strict(),
  agent: {
    title: "List a design's files",
    description:
      "List the supporting files kept with one design (briefs, data, DESIGN.md, images, scripts). index.html is the design itself and is read and saved with read_design_artifact and update_design_artifact.",
  },
});

export const readDesignFile = defineRpc({
  name: "read_design_file",
  input: fileScope.extend({ path: designFilePathSchema }).strict(),
  output: designFileSchema.extend({ content: z.string() }).strict(),
  agent: {
    title: "Read a design file",
    description:
      "Read one supporting file of a design. Text files return utf8 content; images and other binary files return base64. Read the attached brief and data before designing.",
  },
});

export const writeDesignFile = defineRpc({
  name: "write_design_file",
  input: fileScope
    .extend({
      path: designFilePathSchema,
      content: z.string().max(Math.ceil((DESIGN_FILE_MAX_BYTES * 4) / 3) + 4),
      encoding: z.enum(["utf8", "base64"]).optional(),
    })
    .strict(),
  output: designFileSchema,
  agent: {
    title: "Write a design file",
    description:
      "Create or replace one supporting file beside a design, such as DESIGN.md, a stylesheet, data or an image. Reference it from the page by its relative path. Use update_design_artifact for index.html.",
  },
});

export const deleteDesignFile = defineRpc({
  name: "delete_design_file",
  input: fileScope.extend({ path: designFilePathSchema }).strict(),
  output: z.strictObject({ removed: z.boolean() }).strict(),
  agent: {
    title: "Delete a design file",
    description: "Remove one supporting file from a design. index.html cannot be removed this way.",
  },
});

export const filesOperationNames = [
  listDesignFiles.name,
  readDesignFile.name,
  writeDesignFile.name,
  deleteDesignFile.name,
] as const;
