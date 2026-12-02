import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import { designArtifactIdSchema } from "../design";
import { TOKEN_SOURCE_MAX_CHARS } from "../design-tokens";
import { TOKEN_EXPORT_FORMATS } from "../token-export";
import { designScopeSchema } from "./scope";

/**
 * Export design tokens as CSS variables, a Tailwind v4 @theme block or DTCG JSON. Read only: it
 * returns text and changes no design. To apply the CSS, edit the design with update_design_artifact.
 */
export const exportDesignTokensRpc = defineRpc({
  name: "export_design_tokens",
  input: designScopeSchema
    .extend({
      /** Export the tokens a stored design declares in its own <style> elements. */
      artifactId: designArtifactIdSchema.optional(),
      /** Or export pasted CSS custom properties, a Tailwind config object or DTCG JSON. */
      source: z.string().min(1).max(TOKEN_SOURCE_MAX_CHARS).optional(),
      format: z.enum(TOKEN_EXPORT_FORMATS as unknown as [string, ...string[]]),
    })
    .strict(),
  output: z
    .strictObject({
      format: z.enum(["css", "tailwind", "dtcg"]),
      fileName: z.string().max(80),
      mediaType: z.string().max(80),
      content: z.string().max(TOKEN_SOURCE_MAX_CHARS + 100_000),
      /** Distinct tokens written. */
      count: z.number().int().min(0),
      warnings: z
        .array(
          z.strictObject({
            code: z.string().max(80),
            message: z.string().max(600),
            path: z.string().max(300).optional(),
          }),
        )
        .max(60),
    })
    .strict(),
  agent: {
    title: "Export design tokens",
    description:
      "Write a design's colours, type, spacing, radii and shadows as `css` custom properties, a Tailwind v4 `tailwind` @theme block or Design Tokens `dtcg` JSON. Pass artifactId to export the tokens a stored design declares in its own <style> elements (CSS custom properties), or pass source with pasted CSS, a Tailwind config object or DTCG JSON to convert between formats. Returns the file text; nothing is written or changed. Themes (prefers-color-scheme dark and [data-theme] blocks) are kept. Use extract_design_tokens first when you need the structured tokens for DESIGN.md.",
  },
});

export const tokenExportOperationNames = [exportDesignTokensRpc.name] as const;
