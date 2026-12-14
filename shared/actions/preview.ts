import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import { designArtifactIdSchema } from "../design";
import { designFilePathSchema } from "./files";
import { designScopeSchema } from "./scope";

export const designPreviewModeSchema = z.enum([
  "managed-file",
  "connected-url",
  "external-app",
  "none",
]);

export const designPreviewSchema = z
  .strictObject({
    mode: designPreviewModeSchema.nullable(),
    url: z.string().max(2000).nullable(),
  })
  .strict();
export type DesignPreview = z.infer<typeof designPreviewSchema>;

const target = designScopeSchema.extend({ artifactId: designArtifactIdSchema }).strict();

export const getDesignPreview = defineRpc({
  name: "get_design_preview",
  input: target,
  output: designPreviewSchema,
  agent: {
    title: "Read a design's preview source",
    description:
      "Read what a design's preview shows: its own page, or a development server address.",
  },
});

export const setDesignPreview = defineRpc({
  name: "set_design_preview",
  input: target.extend(designPreviewSchema.shape).strict(),
  output: designPreviewSchema,
  agent: {
    title: "Set a design's preview source",
    description:
      "Point a design's preview at a running development server (mode connected-url with its http address on the computer running Amble), or back at its own page (mode managed-file). Start the server yourself first.",
  },
});

export const detectDesignPreview = defineRpc({
  name: "detect_design_preview",
  input: target,
  output: z
    .strictObject({ candidates: z.array(z.strictObject({ url: z.string() }).strict()) })
    .strict(),
});

/** Copies a demo pack's input files into a design. */
export const seedDesignDemo = defineRpc({
  name: "seed_design_demo",
  input: target.extend({ demoId: z.string().max(64) }).strict(),
  output: z.strictObject({ files: z.array(z.string()) }).strict(),
});

/** A readable rendering of a document kept beside a design (Word, slides, spreadsheet). */
export const previewDesignFile = defineRpc({
  name: "preview_design_file",
  input: target.extend({ path: designFilePathSchema }).strict(),
  output: z.record(z.string(), z.unknown()),
});

export const previewOperationNames = [getDesignPreview.name, setDesignPreview.name] as const;
export const previewPanelOperationNames = [
  detectDesignPreview.name,
  seedDesignDemo.name,
  previewDesignFile.name,
] as const;
