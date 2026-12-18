import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import { designScopeSchema } from "./scope";

export const sourceEditMethods = ["inspect", "apply", "applyBatch", "undo", "redo"] as const;
export type SourceEditMethod = (typeof sourceEditMethods)[number];

/**
 * The element inspector's direct source edits. Panel only: agents edit with patch_design_elements
 * or update_design_artifact. `request` and the result are Open CoDesign's SourceEdit*V1 shapes,
 * validated on the server with its own schemas.
 */
export const designSourceEdit = defineRpc({
  name: "design_source_edit",
  input: designScopeSchema
    .extend({ method: z.enum(sourceEditMethods), request: z.looseObject({}) })
    .strict(),
  output: z.looseObject({ schemaVersion: z.literal(1), status: z.string() }),
});

export const sourceEditOperationNames = [designSourceEdit.name] as const;
