import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import { designScopeSchema } from "./scope";

export const getDesignGuide = defineRpc({
  name: "get_design_guide",
  input: designScopeSchema,
  output: z.strictObject({ guide: z.string().max(20_000) }).strict(),
  agent: {
    title: "Read the Amble Design guide",
    description:
      "Read the design rules and workflow for Amble Design artifacts before creating or editing one. Returns authoring rules, formats, checks and the shared revision workflow.",
  },
});

export const guideOperationNames = [getDesignGuide.name] as const;
