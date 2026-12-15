import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import { DESIGN_MAX_DOCUMENT_CHARS, designArtifactIdSchema } from "../design";
import { DESIGN_MD_MAX_CHARS } from "../design-md";
import { TOKEN_SOURCE_MAX_CHARS } from "../design-tokens";
import { designScopeSchema } from "./scope";

/** Largest rendered PNG or PDF the server returns. The file is also kept under dataDirectory/exports. */
export const EXPORT_MAX_BYTES = 16 * 1024 * 1024;

/** Largest HTML file or ZIP the server builds: the design, its files and a JSX source's runtime. */
export const DOCUMENT_EXPORT_MAX_BYTES = 24 * 1024 * 1024;

/** Largest .pptx the server returns: one PNG per slide, so it is larger than a single export. */
export const PPTX_EXPORT_MAX_BYTES = 24 * 1024 * 1024;

const findingSchema = z.strictObject({
  severity: z.enum(["error", "warning", "info"]),
  code: z.string().max(80),
  path: z.string().max(200),
  message: z.string().max(600),
  line: z.number().int().min(1).optional(),
});

const validationSchema = z.strictObject({
  ok: z.boolean(),
  findings: z.array(findingSchema).max(200),
  summary: z.strictObject({
    bytes: z.number().int().min(0),
    lines: z.number().int().min(0),
    hasFrontmatter: z.boolean(),
    title: z.string().max(300).nullable(),
    sections: z.array(z.string().max(300)).max(400),
    colorValues: z.number().int().min(0),
    errors: z.number().int().min(0),
    warnings: z.number().int().min(0),
    infos: z.number().int().min(0),
  }),
});

const sourceSchema = z.strictObject({
  kind: z.enum(["manual", "preset"]),
  presetId: z.string().min(1).max(64).optional(),
  locale: z.string().min(2).max(12).optional(),
});

const workspaceDesignSystemSchema = z.strictObject({
  /** False until a DESIGN.md has been stored for this workspace. */
  exists: z.boolean(),
  content: z.string().max(DESIGN_MD_MAX_CHARS),
  /** 0 while nothing is stored; increases by one on every successful set. */
  revision: z.number().int().min(0),
  updatedAt: z.number().int().min(0).nullable(),
  source: sourceSchema.nullable(),
  validation: validationSchema,
});

export const getWorkspaceDesignSystem = defineRpc({
  name: "get_workspace_design_system",
  input: designScopeSchema,
  output: workspaceDesignSystemSchema,
  agent: {
    title: "Read the workspace DESIGN.md",
    description:
      "Read the DESIGN.md that this workspace's designs should follow, with its revision and a validation summary. Call this before creating or restyling a design: if exists is true, follow its colours, type, spacing and rules instead of inventing a style. The file is plugin data, not a project file.",
  },
});

export const setWorkspaceDesignSystem = defineRpc({
  name: "set_workspace_design_system",
  input: designScopeSchema
    .extend({
      content: z.string().max(DESIGN_MD_MAX_CHARS),
      /** The `revision` from get_workspace_design_system (0 when none exists). */
      expectedRevision: z.number().int().min(0),
      source: sourceSchema.optional(),
    })
    .strict(),
  output: workspaceDesignSystemSchema,
  agent: {
    title: "Set the workspace DESIGN.md",
    description:
      "Store the DESIGN.md for this workspace (up to 200,000 characters). Pass the revision from get_workspace_design_system as expectedRevision; a conflict means someone changed it, so read it again. Content with validation errors is rejected: run validate_design_md first. An empty string removes the stored file. It becomes the baton that later agents read; write decisions, token names and values, not marketing copy.",
  },
});

export const validateDesignMdRpc = defineRpc({
  name: "validate_design_md",
  input: designScopeSchema
    .extend({
      /** Text to check. Omit to check the workspace's stored DESIGN.md. */
      content: z
        .string()
        .max(DESIGN_MD_MAX_CHARS + 1)
        .optional(),
    })
    .strict(),
  output: validationSchema,
  agent: {
    title: "Validate a DESIGN.md",
    description:
      "Check DESIGN.md text (or the stored workspace file when content is omitted) and return structured findings with severity, code, path and line. Errors block set_workspace_design_system; warnings and info are advice. Covers optional YAML frontmatter (name, colors, typography, rounded, spacing, components), section structure (at least seven H2 sections, no empty or duplicate ones), colour values and unsafe content.",
  },
});

const tokenEntrySchema = z.strictObject({
  name: z.string().max(200),
  value: z.string().max(600),
  hex: z.string().max(12).optional(),
  theme: z.string().max(80).optional(),
});

export const extractDesignTokensRpc = defineRpc({
  name: "extract_design_tokens",
  input: designScopeSchema
    .extend({
      /** The text itself: CSS with custom properties, a Tailwind config object, or DTCG JSON. */
      source: z.string().min(1).max(TOKEN_SOURCE_MAX_CHARS),
      format: z.enum(["auto", "css", "tailwind", "dtcg"]).optional(),
    })
    .strict(),
  output: z
    .strictObject({
      format: z.enum(["css", "tailwind", "dtcg"]),
      colors: z.array(tokenEntrySchema).max(2_000),
      typography: z
        .array(
          tokenEntrySchema.extend({
            property: z.enum([
              "fontFamily",
              "fontSize",
              "fontWeight",
              "lineHeight",
              "letterSpacing",
            ]),
          }),
        )
        .max(2_000),
      spacing: z.array(tokenEntrySchema).max(2_000),
      radii: z.array(tokenEntrySchema).max(2_000),
      shadows: z.array(tokenEntrySchema).max(2_000),
      otherCount: z.number().int().min(0),
      warnings: z
        .array(
          z.strictObject({
            code: z.string().max(80),
            message: z.string().max(600),
            path: z.string().max(300).optional(),
          }),
        )
        .max(40),
      truncated: z.boolean(),
      designMdFrontmatter: z.string().max(200_000),
      nextStep: z.string().max(1_000),
    })
    .strict(),
  agent: {
    title: "Extract design tokens",
    description:
      "Turn pasted CSS custom properties (including Tailwind v4 @theme), a Tailwind config object or Design Tokens (DTCG) JSON into normalized colours, type, spacing, radii and shadows. Pass the text itself as source (up to 512,000 characters); nothing is fetched or executed, so paste the file contents. The result includes designMdFrontmatter: merge it into the workspace DESIGN.md, describe usage in the prose sections, validate, then store it with set_workspace_design_system.",
  },
});

const viewportSchema = z.strictObject({
  width: z.number().int().min(320).max(3_840),
  height: z.number().int().min(240).max(4_096),
});

/** UI only: the result carries the file bytes, so it is not offered to agents. */
export const exportDesign = defineRpc({
  name: "export_design",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      format: z.enum(["png", "pdf"]),
      viewport: viewportSchema.optional(),
    })
    .strict(),
  output: z
    .strictObject({
      format: z.enum(["png", "pdf"]),
      fileName: z.string().min(1).max(120),
      mediaType: z.string().max(80),
      bytes: z.number().int().min(1).max(EXPORT_MAX_BYTES),
      /** Absolute path of the kept copy under the plugin data directory. */
      path: z.string().max(1_000),
      base64: z.string().max(Math.ceil((EXPORT_MAX_BYTES * 4) / 3) + 8),
    })
    .strict(),
});

/** UI only: one picture per slide (or one for a page that is not a deck). Carries file bytes. */
export const exportDesignPptx = defineRpc({
  name: "export_design_pptx",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      /** Text, shapes and tables stay editable instead of one picture per slide. */
      editable: z.boolean().optional(),
    })
    .strict(),
  output: z
    .strictObject({
      fileName: z.string().min(1).max(120),
      mediaType: z.string().max(120),
      bytes: z.number().int().min(1).max(PPTX_EXPORT_MAX_BYTES),
      slides: z.number().int().min(1).max(200),
      path: z.string().max(1_000),
      base64: z.string().max(Math.ceil((PPTX_EXPORT_MAX_BYTES * 4) / 3) + 8),
      warnings: z.array(z.string().max(400)).max(40).optional(),
    })
    .strict(),
});

/** UI only: the design as one HTML file or a ZIP, with its files. Needs no browser. */
export const exportDesignDocument = defineRpc({
  name: "export_design_document",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      format: z.enum(["html", "zip"]),
      /** The source on screen, including unsaved edits. Omit for the saved revision. */
      source: z.string().max(DESIGN_MAX_DOCUMENT_CHARS).optional(),
    })
    .strict(),
  output: z
    .strictObject({
      fileName: z.string().min(1).max(120),
      mediaType: z.string().max(80),
      bytes: z.number().int().min(1).max(DOCUMENT_EXPORT_MAX_BYTES),
      /** Files in the archive; 1 for HTML. */
      files: z.number().int().min(1),
      base64: z.string().max(Math.ceil((DOCUMENT_EXPORT_MAX_BYTES * 4) / 3) + 8),
    })
    .strict(),
});

/** UI only: tells the Export menu whether this computer can render PNG and PDF files. */
export const getExportCapabilities = defineRpc({
  name: "get_export_capabilities",
  input: designScopeSchema,
  output: z
    .strictObject({
      render: z.boolean(),
      browser: z.string().max(80).nullable(),
      formats: z.array(z.enum(["png", "pdf", "pptx"])).max(3),
      maxBytes: z.number().int().min(1),
    })
    .strict(),
});

/** Agent-visible operations. The export operations and `get_export_capabilities` serve the panel only. */
export const streamDOperationNames = [
  getWorkspaceDesignSystem.name,
  setWorkspaceDesignSystem.name,
  validateDesignMdRpc.name,
  extractDesignTokensRpc.name,
] as const;

export const streamDPanelOperationNames = [
  exportDesign.name,
  exportDesignPptx.name,
  exportDesignDocument.name,
  getExportCapabilities.name,
] as const;
