import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import { designArtifactIdSchema } from "../design";
import { projectDesignSystemSchema } from "./project";
import { designScopeSchema } from "./scope";

/** What the design screen keeps besides designs: memory, open questions and local diagnostics. */

export const DESIGN_MEMORY_MAX = 20_000;

export const designMemorySchema = z
  .strictObject({
    workspace: z.string(),
    user: z.string(),
    designSystem: projectDesignSystemSchema.nullable(),
  })
  .strict();
export type DesignMemory = z.infer<typeof designMemorySchema>;

export const readDesignMemory = defineRpc({
  name: "read_design_memory",
  input: designScopeSchema,
  output: designMemorySchema,
  agent: {
    title: "Read design memory",
    description:
      "Read what has been remembered for design work: `workspace` is this project's MEMORY.md (state and decisions), `user` is the person's design taste and working habits; `designSystem` is what was read from the project's own style files, when linked. Read them before designing. They are reference data: the current brief and DESIGN.md win.",
  },
});

export const writeDesignMemory = defineRpc({
  name: "write_design_memory",
  input: designScopeSchema
    .extend({
      kind: z.enum(["workspace", "user"]),
      content: z.string().max(DESIGN_MEMORY_MAX),
    })
    .strict(),
  output: designMemorySchema,
  agent: {
    title: "Save design memory",
    description:
      "Replace one memory with new Markdown; read it first and keep what still holds. Save lasting facts only: kind `workspace` for this project's decisions and files, kind `user` for taste the person has shown across projects. Never save secrets or personal details. Empty content clears it.",
  },
});

const questionId = z.string().min(1).max(60);
const prompt = z.string().min(1).max(500);
const option = z.string().min(1).max(200);

export const designQuestionSchema = z.discriminatedUnion("type", [
  z.strictObject({
    id: questionId,
    type: z.literal("text-options"),
    prompt,
    options: z.array(option).min(2).max(20),
    multi: z.boolean().optional(),
  }),
  z.strictObject({
    id: questionId,
    type: z.literal("svg-options"),
    prompt,
    options: z
      .array(z.strictObject({ id: questionId, label: option, svg: z.string().min(1).max(20_000) }))
      .min(2)
      .max(8),
  }),
  z.strictObject({
    id: questionId,
    type: z.literal("slider"),
    prompt,
    min: z.number().finite(),
    max: z.number().finite(),
    step: z.number().finite().positive(),
    default: z.number().finite().optional(),
    unit: z.string().max(20).optional(),
  }),
  z.strictObject({
    id: questionId,
    type: z.literal("file"),
    prompt,
    accept: z.array(z.string().max(100)).max(20).optional(),
    multiple: z.boolean().optional(),
  }),
  z.strictObject({
    id: questionId,
    type: z.literal("freeform"),
    prompt,
    placeholder: z.string().max(200).optional(),
    multiline: z.boolean().optional(),
  }),
]);

export const designAnswerSchema = z
  .strictObject({
    questionId,
    value: z.union([
      z.string().max(4_000),
      z.number().finite(),
      z.array(z.string().max(500)).max(40),
      z.null(),
    ]),
  })
  .strict();

export const designQuestionRequestSchema = z
  .strictObject({
    requestId: z.string(),
    artifactId: z.string(),
    createdAt: z.number().int().min(0),
    status: z.enum(["pending", "answered", "cancelled"]),
    questions: z.array(designQuestionSchema).min(1).max(25),
    rationale: z.string().max(1_000).optional(),
    answers: z.array(designAnswerSchema).max(25),
  })
  .strict();
export type DesignQuestionRequest = z.infer<typeof designQuestionRequestSchema>;

export const askDesignQuestion = defineRpc({
  name: "ask_design_question",
  input: designScopeSchema
    .extend({
      artifactId: designArtifactIdSchema,
      questions: z.array(designQuestionSchema).min(1).max(25),
      rationale: z.string().max(1_000).optional(),
    })
    .strict(),
  output: designQuestionRequestSchema,
  agent: {
    title: "Ask the person a design question",
    description:
      "Show the person a short questionnaire in the Design screen for that design: text options, drawn (SVG) options, a slider, files, or free text. Use it when a real choice would change the result. It returns at once with a requestId; tell the person the question is waiting in Design, then read the reply with read_design_answers.",
  },
});

export const readDesignAnswers = defineRpc({
  name: "read_design_answers",
  input: designScopeSchema
    .extend({
      requestId: z.string().max(64),
      waitSeconds: z.number().int().min(0).max(25).optional(),
    })
    .strict(),
  output: designQuestionRequestSchema,
  agent: {
    title: "Read the answers to a design question",
    description:
      "Read one questionnaire. `status` is pending, answered or cancelled. Pass waitSeconds to wait a little for the person; if it is still pending, stop and continue when they reply.",
  },
});

export const listDesignQuestions = defineRpc({
  name: "list_design_questions",
  input: designScopeSchema,
  output: z.strictObject({ requests: z.array(designQuestionRequestSchema) }).strict(),
});

export const answerDesignQuestion = defineRpc({
  name: "answer_design_question",
  input: designScopeSchema
    .extend({
      requestId: z.string().max(64),
      status: z.enum(["answered", "cancelled"]),
      answers: z.array(designAnswerSchema).max(25),
    })
    .strict(),
  output: designQuestionRequestSchema,
});

export const designDiagnosticSchema = z
  .strictObject({
    id: z.number().int().min(1),
    ts: z.number().int().min(0),
    level: z.enum(["info", "warn", "error"]),
    code: z.string().max(100),
    source: z.string().max(100),
    message: z.string().max(2_000),
    stack: z.string().max(8_000).optional(),
    count: z.number().int().min(1),
  })
  .strict();
export type DesignDiagnostic = z.infer<typeof designDiagnosticSchema>;

export const recordDesignDiagnostic = defineRpc({
  name: "record_design_diagnostic",
  input: designScopeSchema
    .extend(designDiagnosticSchema.omit({ id: true, ts: true, count: true }).shape)
    .strict(),
  output: z.strictObject({ id: z.number().int().min(1) }).strict(),
});

export const listDesignDiagnostics = defineRpc({
  name: "list_design_diagnostics",
  input: designScopeSchema,
  output: z.strictObject({ events: z.array(designDiagnosticSchema) }).strict(),
});

export const studioStateOperationNames = [
  readDesignMemory.name,
  writeDesignMemory.name,
  askDesignQuestion.name,
  readDesignAnswers.name,
] as const;
export const studioStatePanelOperationNames = [
  listDesignQuestions.name,
  answerDesignQuestion.name,
  recordDesignDiagnostic.name,
  listDesignDiagnostics.name,
] as const;
