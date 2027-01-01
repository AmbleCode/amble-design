import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import { designArtifactIdSchema } from "../design";
import { designFilePathSchema } from "./files";
import { designScopeSchema } from "./scope";

/** `builtin:<slug>`, a personal system's UUID, or a bundled preset system id. */
export const designSystemIdSchema = z.string().min(1).max(80);
const nameSchema = z.string().min(1).max(160);
const descriptionSchema = z.string().max(2_000);
const designMdSchema = z.string().max(1_000_000);
const sourceTextSchema = z.string().max(4_200_000);

const tokenCount = z.number().int().nonnegative();
const importSummarySchema = z.strictObject({
  sourceKind: z.enum(["codebase", "file", "design"]),
  visitedFiles: tokenCount,
  matchedFiles: tokenCount,
  truncated: z.boolean(),
  extractedCounts: z.strictObject({
    colors: tokenCount,
    typography: tokenCount,
    rounded: tokenCount,
    spacing: tokenCount,
    bodySections: tokenCount,
  }),
  reportCounts: z.strictObject({
    clamped: tokenCount,
    unsupported: tokenCount,
    unresolved: tokenCount,
    otherThemes: tokenCount,
    shadowed: tokenCount,
    skippedFiles: tokenCount,
  }),
  completenessWarnings: z.array(z.string()),
  examples: z.array(z.strictObject({
    kind: z.enum(["clamped", "unsupported", "unresolved", "other-theme", "shadowed", "skipped"]),
    label: z.string(),
    detail: z.string(),
  })),
});
export type DesignSystemImportSummary = z.infer<typeof importSummarySchema>;

export const designSystemSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    id: designSystemIdSchema,
    name: z.string(),
    description: z.string(),
    category: z.string().optional(),
    sampleMode: z.enum(["generated", "custom"]).optional(),
    warnings: z.array(z.string()).optional(),
    importSummary: importSummarySchema.optional(),
    builtin: z.boolean(),
    status: z.enum(["draft", "ready"]),
    source: z
      .strictObject({
        name: z.string(),
        url: z.string().optional(),
        license: z.string().optional(),
        systemId: z.string().optional(),
      })
      .strict(),
    /** The design that mirrors this system in the calling workspace, when one is open. */
    sessionDesignId: z.string().nullable(),
    thumbnail: z.string().nullable(),
    issues: z.array(z.string()),
  })
  .strict();
export type DesignSystemSummary = z.infer<typeof designSystemSchema>;

export const designSystemDetailSchema = z
  .strictObject({
    system: designSystemSchema,
    designMd: sourceTextSchema,
    previewSource: sourceTextSchema,
    fingerprint: z.string(),
  })
  .strict();
export type DesignSystemDetail = z.infer<typeof designSystemDetailSchema>;

const byId = designScopeSchema.extend({ id: designSystemIdSchema }).strict();

export const listDesignSystems = defineRpc({
  name: "list_design_systems",
  input: designScopeSchema,
  output: z.strictObject({ systems: z.array(designSystemSchema) }).strict(),
  agent: {
    title: "List design systems",
    description:
      "List this computer's design-system library: the built-in references and the person's own systems, with ids, draft or ready status and any problems.",
  },
});

export const readDesignSystem = defineRpc({
  name: "read_design_system",
  input: byId,
  output: designSystemDetailSchema,
  agent: {
    title: "Read a design system",
    description:
      "Read one library system's DESIGN.md and its App.jsx sample page, with the fingerprint to pass when writing.",
  },
});

export const createDesignSystem = defineRpc({
  name: "create_design_system",
  input: designScopeSchema
    .extend({ name: nameSchema, description: descriptionSchema.optional() })
    .strict(),
  output: designSystemDetailSchema,
  agent: {
    title: "Create a design system",
    description:
      "Create a personal design system with a starter DESIGN.md and sample page. Then refine them with write_design_system_file and check with validate_design_system.",
  },
});

export const forkDesignSystem = defineRpc({
  name: "fork_design_system",
  input: byId.extend({ name: nameSchema.optional() }).strict(),
  output: designSystemDetailSchema,
  agent: {
    title: "Copy a design system",
    description:
      "Make an editable personal copy of a built-in, preset or personal design system. Built-in systems can only be changed through a copy.",
  },
});

export const writeDesignSystemFile = defineRpc({
  name: "write_design_system_file",
  input: byId
    .extend({
      file: z.enum(["DESIGN.md", "App.jsx"]),
      content: designMdSchema,
      expectedFingerprint: z.string().max(64).optional(),
    })
    .strict(),
  output: designSystemDetailSchema,
  agent: {
    title: "Edit a design system",
    description:
      "Replace a personal design system's DESIGN.md (tokens and rules) or App.jsx (the sample page shown in the library; React and ReactDOM are globals, no imports). Read it first and pass its fingerprint. Run validate_design_system afterwards.",
  },
});

export const validateDesignSystem = defineRpc({
  name: "validate_design_system",
  input: byId,
  output: designSystemDetailSchema.extend({ renderChecked: z.boolean() }).strict(),
  agent: {
    title: "Validate a design system",
    description:
      "Check a design system's DESIGN.md and, when this computer has Chrome or Edge, render its sample page. A system must be ready before it can be applied to a design. renderChecked says whether the page was actually rendered.",
  },
});

export const updateDesignSystem = defineRpc({
  name: "update_design_system",
  input: byId.extend({ name: nameSchema, description: descriptionSchema }).strict(),
  output: designSystemDetailSchema,
  agent: {
    title: "Rename a design system",
    description: "Change a personal design system's name and description.",
  },
});

export const importDesignSystem = defineRpc({
  name: "import_design_system",
  input: designScopeSchema
    .extend({
      /** Take DESIGN.md and its assets from this design's files. */
      artifactId: designArtifactIdSchema.optional(),
      /** Or from a chosen DESIGN.md file, with the local assets it references. */
      designMd: designMdSchema.optional(),
      assets: z
        .array(
          z
            .strictObject({ path: designFilePathSchema, content: z.string().max(5_600_000) })
            .strict(),
        )
        .max(64)
        .optional(),
      name: nameSchema.optional(),
    })
    .strict(),
  output: designSystemDetailSchema,
  agent: {
    title: "Import a design system",
    description:
      "Add a personal design system from a design's DESIGN.md file (artifactId), or from DESIGN.md text with its referenced assets in base64 (designMd).",
  },
});

export const applyDesignSystem = defineRpc({
  name: "apply_design_system",
  input: byId.extend({ artifactId: designArtifactIdSchema }).strict(),
  output: z.strictObject({ files: z.array(z.string()) }).strict(),
  agent: {
    title: "Apply a design system to a design",
    description:
      "Copy a ready system's DESIGN.md and referenced assets into a design's files. Existing files are never overwritten. Read DESIGN.md before styling the design.",
  },
});

export const removeDesignSystem = defineRpc({
  name: "delete_design_system",
  input: byId,
  output: z.strictObject({ removed: z.boolean() }).strict(),
});

export const exportDesignSystem = defineRpc({
  name: "export_design_system",
  input: byId,
  output: z.strictObject({ filename: z.string(), content: sourceTextSchema }).strict(),
});

export const importWorkspaceDesignSystem = defineRpc({
  name: "import_workspace_design_system",
  input: designScopeSchema,
  output: z.discriminatedUnion("status", [
    z.strictObject({ status: z.literal("imported"), detail: designSystemDetailSchema, summary: importSummarySchema }),
    z.strictObject({ status: z.literal("empty"), directoryName: z.string(), summary: importSummarySchema }),
  ]),
});

export const resetDesignSystemSample = defineRpc({
  name: "reset_design_system_sample",
  input: byId.extend({ expectedFingerprint: z.string().min(1).max(64) }).strict(),
  output: designSystemDetailSchema,
});

export const openDesignSystemEditor = defineRpc({
  name: "open_design_system_editor",
  input: byId,
  output: z.strictObject({ artifactId: designArtifactIdSchema }).strict(),
});

/** Deleting, exporting and opening the editor stay with the person at the panel. */
export const designSystemOperationNames = [
  listDesignSystems.name,
  readDesignSystem.name,
  createDesignSystem.name,
  forkDesignSystem.name,
  writeDesignSystemFile.name,
  validateDesignSystem.name,
  updateDesignSystem.name,
  importDesignSystem.name,
  applyDesignSystem.name,
] as const;
export const designSystemPanelOperationNames = [
  removeDesignSystem.name,
  exportDesignSystem.name,
  openDesignSystemEditor.name,
  resetDesignSystemSample.name,
  importWorkspaceDesignSystem.name,
] as const;
