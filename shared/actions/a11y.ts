import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import { A11Y_MAX_FINDINGS } from "../a11y";
import { designArtifactIdSchema } from "../design";
import { designScopeSchema } from "./scope";

/**
 * Static accessibility check of a stored design: names, labels, language, headings, landmarks,
 * duplicate ids and text contrast it can resolve from the source. Read only: it records no
 * revision. A fix is an ordinary update_design_artifact or patch_design_elements call.
 */
export const checkDesignAccessibilityRpc = defineRpc({
  name: "check_design_accessibility",
  input: designScopeSchema.extend({ artifactId: designArtifactIdSchema }).strict(),
  output: z
    .strictObject({
      findings: z
        .array(
          z.strictObject({
            severity: z.enum(["error", "warning", "info"]),
            code: z.string().max(60),
            path: z.string().max(200),
            message: z.string().max(600),
            wcag: z.string().max(12).optional(),
            line: z.number().int().min(1),
          }),
        )
        .max(A11Y_MAX_FINDINGS),
      summary: z.strictObject({
        errors: z.number().int().min(0),
        warnings: z.number().int().min(0),
        infos: z.number().int().min(0),
        elements: z.number().int().min(0),
        contrastChecked: z.number().int().min(0),
        contrastSkipped: z.number().int().min(0),
      }),
      limits: z.string().max(600),
      truncated: z.boolean(),
    })
    .strict(),
  agent: {
    title: "Check design accessibility",
    description:
      "Check a stored design's HTML for common accessibility problems: missing image alt text, unnamed links, buttons and form fields, missing page language and title, heading order, duplicate ids, zoom-blocking viewports and text colour contrast it can work out from the source. Each finding has a severity, a code, a CSS-style path, the WCAG criterion and a line. This is a static check: it cannot see rendered layout, focus order, media queries, scripts or image contents, and the result's limits field says so. Report a clean result as 'no problems found in what could be checked', never as 'accessible'. Read only; fix problems with update_design_artifact or patch_design_elements, then check again.",
  },
});

export const a11yOperationNames = [checkDesignAccessibilityRpc.name] as const;
