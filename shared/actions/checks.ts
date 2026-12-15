import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import { designArtifactIdSchema } from "../design";
import { designScopeSchema, documentHtml } from "./scope";

const artifactScope = designScopeSchema.extend({ artifactId: designArtifactIdSchema }).strict();
const kitSlug = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/u)
  .max(60);

const selector = z.string().min(1).max(256);
const text = z.string().max(2000);
const stepSchema = z.union([
  z.strictObject({ action: z.literal("click"), selector }),
  z.strictObject({ action: z.literal("fill"), selector, value: text }),
  z.strictObject({ action: z.literal("select"), selector, value: text }),
  z.strictObject({ action: z.literal("press"), selector, key: z.enum(["Enter", "Escape", "Tab"]) }),
  z.strictObject({
    action: z.literal("assert"),
    selector,
    visible: z.boolean().optional(),
    text: z.string().min(1).max(2000).optional(),
    value: text.optional(),
  }),
]);

const finding = z.strictObject({
  message: z.string(),
  source: z.string().optional(),
  lineno: z.number().optional(),
});

export const checkDesign = defineRpc({
  name: "check_design",
  input: artifactScope
    .extend({
      viewport: z
        .strictObject({
          width: z.number().int().min(240).max(2560),
          height: z.number().int().min(240).max(1600),
        })
        .optional(),
      /** Capture the whole page rather than the first screen (up to 4096 px). */
      fullPage: z.boolean().optional(),
      steps: z.array(stepSchema).max(16).optional(),
    })
    .strict(),
  output: z.strictObject({
    status: z.enum(["ok", "has_errors"]),
    errors: z.array(finding),
    warnings: z.array(finding),
    blockedRemote: z.array(z.string()),
    layoutIssues: z.array(
      z.strictObject({
        check: z.string(),
        viewportWidth: z.number(),
        selector: z.string(),
        message: z.string(),
        measured: z.number().optional(),
        limit: z.number().optional(),
      }),
    ),
    metrics: z.strictObject({
      nodes: z.number(),
      width: z.number(),
      height: z.number(),
      loadMs: z.number(),
    }),
    visibleText: z.string(),
    steps: z
      .array(
        z.strictObject({
          index: z.number(),
          action: z.string(),
          selector: z.string(),
          ok: z.boolean(),
          reason: z.string().optional(),
        }),
      )
      .optional(),
    /** A PNG on the computer running Amble; open it to look at the design. */
    screenshotPath: z.string().nullable(),
  }),
  agent: {
    title: "Check a design (screenshot self-check)",
    description:
      "Self-check a design before reporting it finished: static HTML checks, then the page is loaded in an isolated headless browser with no network. Returns errors, warnings, layout and contrast findings, visible text and screenshotPath; open that PNG and look at it. blockedRemote lists web addresses the check refused. Optional steps click, fill, select, press and assert. Fix errors and check again, at most three times.",
  },
});

export const decomposeToUiKit = defineRpc({
  name: "decompose_to_ui_kit",
  input: artifactScope
    .extend({
      slug: kitSlug,
      indexHtml: documentHtml,
      components: z
        .array(
          z.strictObject({
            name: z.string().min(1).max(80),
            filename: z.string().regex(/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,80}\.(tsx|jsx|ts|js)$/u),
            source: z.string().max(200_000),
            propsSummary: z.string().max(600).optional(),
          }),
        )
        .max(40),
      tokens: z
        .array(
          z.strictObject({
            name: z.string().min(1).max(80),
            value: z.string().min(1).max(200),
            category: z.enum(["color", "spacing", "typography", "radius", "shadow"]),
          }),
        )
        .max(300),
      readmeNotes: z.string().max(4000).optional(),
    })
    .strict(),
  output: z.strictObject({
    slug: z.string(),
    componentCount: z.number(),
    tokenCount: z.number(),
    files: z.array(z.string()),
  }),
  agent: {
    title: "Break a design into a UI kit",
    description:
      "Only when the person asks for a coding handoff bundle. Read the design, decide the component boundaries, then write them all in one call: a parity-matched index.html, typed components, design tokens, manifest and README under ui_kits/<slug>/ in the design's files. Then call verify_ui_kit_parity.",
  },
});

export const verifyUiKitParity = defineRpc({
  name: "verify_ui_kit_parity",
  input: artifactScope.extend({ slug: kitSlug }).strict(),
  output: z.strictObject({
    parityScore: z.number(),
    status: z.enum(["ok", "needs_iteration"]),
    signals: z.record(z.string(), z.number()),
    counts: z.record(z.string(), z.number()),
    gaps: z.array(z.strictObject({ kind: z.string(), message: z.string() })),
  }),
  agent: {
    title: "Check a UI kit against its design",
    description:
      "Deterministic comparison of ui_kits/<slug>/ with the design: element structure, visible text and token values. Below 0.85, fix the listed gaps with decompose_to_ui_kit and check again.",
  },
});

export const verifyUiKitVisualParity = defineRpc({
  name: "verify_ui_kit_visual_parity",
  input: artifactScope
    .extend({
      slug: kitSlug,
      /** Your answers after looking at both screenshots. Omit on the first call. */
      checks: z
        .array(z.strictObject({ id: z.string(), passed: z.boolean(), reason: z.string().max(600) }))
        .max(12)
        .optional(),
      summary: z.string().max(1000).optional(),
      gaps: z
        .array(
          z.strictObject({
            kind: z.enum([
              "layout",
              "color",
              "typography",
              "spacing",
              "content",
              "component",
              "other",
            ]),
            severity: z.enum(["high", "medium", "low"]),
            description: z.string().max(600),
            suggestion: z.string().max(600),
          }),
        )
        .max(8)
        .optional(),
    })
    .strict(),
  output: z.strictObject({
    status: z.enum(["needs_judgement", "verified", "needs_review", "needs_iteration", "failed"]),
    sourceScreenshotPath: z.string(),
    candidateScreenshotPath: z.string(),
    questions: z.array(z.strictObject({ id: z.string(), question: z.string() })).optional(),
    report: z.record(z.string(), z.unknown()).optional(),
  }),
  agent: {
    title: "Compare a UI kit with its design visually",
    description:
      "First call renders the design and ui_kits/<slug>/index.html and returns two screenshot paths and twelve yes/no questions. Open both images, then call again with checks answering every question; unanswered questions count as failed. The score is derived from your answers.",
  },
});

export const checkOperationNames = [
  checkDesign.name,
  decomposeToUiKit.name,
  verifyUiKitParity.name,
  verifyUiKitVisualParity.name,
] as const;
