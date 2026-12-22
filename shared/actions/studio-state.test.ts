import { describe, expect, test } from "vitest";
import {
  answerDesignQuestion,
  askDesignQuestion,
  DESIGN_MEMORY_MAX,
  designAnswerSchema,
  designDiagnosticSchema,
  designMemorySchema,
  designQuestionRequestSchema,
  designQuestionSchema,
  listDesignDiagnostics,
  listDesignQuestions,
  readDesignAnswers,
  readDesignMemory,
  recordDesignDiagnostic,
  studioStateOperationNames,
  studioStatePanelOperationNames,
  writeDesignMemory,
} from "./studio-state";

const scope = { projectId: "p", workspaceId: "w" };
const ok = (c: { input: { safeParse(v: unknown): { success: boolean } } }, v: unknown) =>
  c.input.safeParse(v).success;

describe("design memory", () => {
  test("DESIGN_MEMORY_MAX is 20000", () => {
    expect(DESIGN_MEMORY_MAX).toBe(20_000);
  });

  test("read takes only a scope", () => {
    expect(ok(readDesignMemory, scope)).toBe(true);
    expect(ok(readDesignMemory, { ...scope, x: 1 })).toBe(false);
  });

  test("write accepts both kinds, empty content, and the size limit", () => {
    expect(ok(writeDesignMemory, { ...scope, kind: "workspace", content: "" })).toBe(true);
    expect(ok(writeDesignMemory, { ...scope, kind: "user", content: "a".repeat(20_000) })).toBe(true);
    expect(ok(writeDesignMemory, { ...scope, kind: "user", content: "a".repeat(20_001) })).toBe(false);
    expect(ok(writeDesignMemory, { ...scope, kind: "team", content: "x" })).toBe(false);
    expect(ok(writeDesignMemory, { ...scope, kind: "user" })).toBe(false);
    expect(ok(writeDesignMemory, { ...scope, kind: "user", content: "x", extra: 1 })).toBe(false);
  });

  test("memory output needs both texts and allows a null design system", () => {
    expect(
      designMemorySchema.safeParse({ workspace: "", user: "", designSystem: null }).success,
    ).toBe(true);
    expect(designMemorySchema.safeParse({ workspace: "", user: "" }).success).toBe(false);
    expect(
      designMemorySchema.safeParse({ workspace: "", user: "", designSystem: null, x: 1 }).success,
    ).toBe(false);
  });
});

describe("designQuestionSchema", () => {
  const base = { id: "q1", prompt: "Pick one" };

  test("text-options needs 2 to 20 options", () => {
    const q = (options: string[]) => ({ ...base, type: "text-options", options });
    expect(designQuestionSchema.safeParse(q(["a", "b"])).success).toBe(true);
    expect(designQuestionSchema.safeParse(q(["a"])).success).toBe(false);
    expect(designQuestionSchema.safeParse(q(Array(20).fill("a"))).success).toBe(true);
    expect(designQuestionSchema.safeParse(q(Array(21).fill("a"))).success).toBe(false);
    expect(designQuestionSchema.safeParse(q(["a", ""])).success).toBe(false);
    expect(designQuestionSchema.safeParse(q(["a", "b".repeat(201)])).success).toBe(false);
    expect(designQuestionSchema.safeParse({ ...q(["a", "b"]), multi: true }).success).toBe(true);
  });

  test("svg-options needs 2 to 8 options with an svg of at most 20000 characters", () => {
    const opt = (n: number) => ({ id: `o${n}`, label: "L", svg: "<svg/>" });
    const q = (options: unknown[]) => ({ ...base, type: "svg-options", options });
    expect(designQuestionSchema.safeParse(q([opt(1), opt(2)])).success).toBe(true);
    expect(designQuestionSchema.safeParse(q([opt(1)])).success).toBe(false);
    expect(designQuestionSchema.safeParse(q(Array.from({ length: 8 }, (_, i) => opt(i)))).success).toBe(true);
    expect(designQuestionSchema.safeParse(q(Array.from({ length: 9 }, (_, i) => opt(i)))).success).toBe(false);
    expect(
      designQuestionSchema.safeParse(q([opt(1), { ...opt(2), svg: "a".repeat(20_001) }])).success,
    ).toBe(false);
    expect(designQuestionSchema.safeParse(q([opt(1), { ...opt(2), svg: "" }])).success).toBe(false);
  });

  test("slider needs finite numbers and a positive step", () => {
    const q = { ...base, type: "slider", min: 0, max: 10, step: 1 };
    expect(designQuestionSchema.safeParse(q).success).toBe(true);
    expect(designQuestionSchema.safeParse({ ...q, default: 5, unit: "px" }).success).toBe(true);
    expect(designQuestionSchema.safeParse({ ...q, step: 0 }).success).toBe(false);
    expect(designQuestionSchema.safeParse({ ...q, step: -1 }).success).toBe(false);
    expect(designQuestionSchema.safeParse({ ...q, min: Infinity }).success).toBe(false);
    expect(designQuestionSchema.safeParse({ ...q, max: Number.NaN }).success).toBe(false);
    expect(designQuestionSchema.safeParse({ ...q, unit: "a".repeat(21) }).success).toBe(false);
    expect(designQuestionSchema.safeParse({ ...q, default: Infinity }).success).toBe(false);
  });

  test("file and freeform questions", () => {
    expect(designQuestionSchema.safeParse({ ...base, type: "file" }).success).toBe(true);
    expect(
      designQuestionSchema.safeParse({ ...base, type: "file", accept: ["image/*"], multiple: true })
        .success,
    ).toBe(true);
    expect(
      designQuestionSchema.safeParse({ ...base, type: "file", accept: Array(21).fill("x") }).success,
    ).toBe(false);
    expect(designQuestionSchema.safeParse({ ...base, type: "freeform" }).success).toBe(true);
    expect(
      designQuestionSchema.safeParse({ ...base, type: "freeform", placeholder: "a".repeat(201) })
        .success,
    ).toBe(false);
    expect(
      designQuestionSchema.safeParse({ ...base, type: "freeform", multiline: true }).success,
    ).toBe(true);
  });

  test("id and prompt limits, unknown type and strictness", () => {
    const q = { ...base, type: "freeform" };
    expect(designQuestionSchema.safeParse({ ...q, id: "" }).success).toBe(false);
    expect(designQuestionSchema.safeParse({ ...q, id: "a".repeat(61) }).success).toBe(false);
    expect(designQuestionSchema.safeParse({ ...q, prompt: "" }).success).toBe(false);
    expect(designQuestionSchema.safeParse({ ...q, prompt: "a".repeat(500) }).success).toBe(true);
    expect(designQuestionSchema.safeParse({ ...q, prompt: "a".repeat(501) }).success).toBe(false);
    expect(designQuestionSchema.safeParse({ ...q, type: "checkbox" }).success).toBe(false);
    expect(designQuestionSchema.safeParse({ ...q, options: ["a", "b"] }).success).toBe(false);
  });
});

describe("designAnswerSchema", () => {
  test("accepts string, number, string list and null values", () => {
    for (const value of ["a", 3, ["a", "b"], null]) {
      expect(designAnswerSchema.safeParse({ questionId: "q", value }).success).toBe(true);
    }
  });

  test("rejects other values and over-limit ones", () => {
    for (const value of [true, {}, [1], Infinity, Number.NaN, "a".repeat(4_001), Array(41).fill("a"), ["a".repeat(501)]]) {
      expect(designAnswerSchema.safeParse({ questionId: "q", value }).success).toBe(false);
    }
    expect(designAnswerSchema.safeParse({ questionId: "q", value: "a".repeat(4_000) }).success).toBe(true);
    expect(designAnswerSchema.safeParse({ questionId: "", value: "a" }).success).toBe(false);
    expect(designAnswerSchema.safeParse({ questionId: "q" }).success).toBe(false);
    expect(designAnswerSchema.safeParse({ questionId: "q", value: null, x: 1 }).success).toBe(false);
  });
});

describe("designQuestionRequestSchema", () => {
  const q = { id: "q", type: "freeform", prompt: "p" };
  const base = {
    requestId: "r",
    artifactId: "a",
    createdAt: 0,
    status: "pending",
    questions: [q],
    answers: [],
  };

  test("accepts a pending request and each status", () => {
    for (const status of ["pending", "answered", "cancelled"]) {
      expect(designQuestionRequestSchema.safeParse({ ...base, status }).success).toBe(true);
    }
    expect(designQuestionRequestSchema.safeParse({ ...base, rationale: "why" }).success).toBe(true);
  });

  test("rejects bad statuses, timestamps and counts", () => {
    expect(designQuestionRequestSchema.safeParse({ ...base, status: "done" }).success).toBe(false);
    expect(designQuestionRequestSchema.safeParse({ ...base, createdAt: -1 }).success).toBe(false);
    expect(designQuestionRequestSchema.safeParse({ ...base, createdAt: 1.5 }).success).toBe(false);
    expect(designQuestionRequestSchema.safeParse({ ...base, questions: [] }).success).toBe(false);
    expect(designQuestionRequestSchema.safeParse({ ...base, questions: Array(25).fill(q) }).success).toBe(true);
    expect(designQuestionRequestSchema.safeParse({ ...base, questions: Array(26).fill(q) }).success).toBe(false);
    const answer = { questionId: "q", value: null };
    expect(designQuestionRequestSchema.safeParse({ ...base, answers: Array(26).fill(answer) }).success).toBe(false);
    expect(designQuestionRequestSchema.safeParse({ ...base, rationale: "a".repeat(1_001) }).success).toBe(false);
    expect(designQuestionRequestSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
  });
});

describe("question operations", () => {
  const q = { id: "q", type: "freeform", prompt: "p" };

  test("ask_design_question needs an artifact and 1 to 25 questions", () => {
    const base = { ...scope, artifactId: "page-1", questions: [q] };
    expect(ok(askDesignQuestion, base)).toBe(true);
    expect(ok(askDesignQuestion, { ...base, rationale: "r" })).toBe(true);
    expect(ok(askDesignQuestion, { ...base, questions: [] })).toBe(false);
    expect(ok(askDesignQuestion, { ...base, questions: Array(26).fill(q) })).toBe(false);
    expect(ok(askDesignQuestion, { ...base, artifactId: "Bad Id" })).toBe(false);
    expect(ok(askDesignQuestion, { ...base, extra: 1 })).toBe(false);
  });

  test("read_design_answers: requestId max 64, waitSeconds 0..25", () => {
    const base = { ...scope, requestId: "r" };
    expect(ok(readDesignAnswers, base)).toBe(true);
    expect(ok(readDesignAnswers, { ...base, waitSeconds: 0 })).toBe(true);
    expect(ok(readDesignAnswers, { ...base, waitSeconds: 25 })).toBe(true);
    expect(ok(readDesignAnswers, { ...base, waitSeconds: 26 })).toBe(false);
    expect(ok(readDesignAnswers, { ...base, waitSeconds: -1 })).toBe(false);
    expect(ok(readDesignAnswers, { ...base, waitSeconds: 1.5 })).toBe(false);
    expect(ok(readDesignAnswers, { ...base, requestId: "a".repeat(64) })).toBe(true);
    expect(ok(readDesignAnswers, { ...base, requestId: "a".repeat(65) })).toBe(false);
    expect(ok(readDesignAnswers, scope)).toBe(false);
  });

  test("answer_design_question only allows answered or cancelled", () => {
    const base = { ...scope, requestId: "r", status: "answered", answers: [] };
    expect(ok(answerDesignQuestion, base)).toBe(true);
    expect(ok(answerDesignQuestion, { ...base, status: "cancelled" })).toBe(true);
    expect(ok(answerDesignQuestion, { ...base, status: "pending" })).toBe(false);
    expect(ok(answerDesignQuestion, { ...base, answers: Array(26).fill({ questionId: "q", value: 1 }) })).toBe(false);
    expect(ok(answerDesignQuestion, { ...base, answers: undefined })).toBe(false);
  });

  test("list_design_questions returns a list of requests", () => {
    expect(ok(listDesignQuestions, scope)).toBe(true);
    expect(listDesignQuestions.output.safeParse({ requests: [] }).success).toBe(true);
    expect(listDesignQuestions.output.safeParse({ requests: [{}] }).success).toBe(false);
    expect(listDesignQuestions.output.safeParse({}).success).toBe(false);
  });
});

describe("diagnostics", () => {
  const event = { id: 1, ts: 0, level: "info", code: "c", source: "s", message: "m", count: 1 };

  test("designDiagnosticSchema limits", () => {
    expect(designDiagnosticSchema.safeParse(event).success).toBe(true);
    expect(designDiagnosticSchema.safeParse({ ...event, stack: "s" }).success).toBe(true);
    expect(designDiagnosticSchema.safeParse({ ...event, id: 0 }).success).toBe(false);
    expect(designDiagnosticSchema.safeParse({ ...event, ts: -1 }).success).toBe(false);
    expect(designDiagnosticSchema.safeParse({ ...event, count: 0 }).success).toBe(false);
    expect(designDiagnosticSchema.safeParse({ ...event, level: "fatal" }).success).toBe(false);
    expect(designDiagnosticSchema.safeParse({ ...event, code: "a".repeat(101) }).success).toBe(false);
    expect(designDiagnosticSchema.safeParse({ ...event, message: "a".repeat(2_001) }).success).toBe(false);
    expect(designDiagnosticSchema.safeParse({ ...event, stack: "a".repeat(8_001) }).success).toBe(false);
    expect(designDiagnosticSchema.safeParse({ ...event, stack: "a".repeat(8_000) }).success).toBe(true);
  });

  test("record_design_diagnostic omits id, ts and count", () => {
    const input = { ...scope, level: "warn", code: "c", source: "s", message: "m" };
    expect(ok(recordDesignDiagnostic, input)).toBe(true);
    expect(ok(recordDesignDiagnostic, { ...input, id: 1 })).toBe(false);
    expect(ok(recordDesignDiagnostic, { ...input, ts: 1 })).toBe(false);
    expect(ok(recordDesignDiagnostic, { ...input, count: 1 })).toBe(false);
    expect(ok(recordDesignDiagnostic, { ...input, level: "debug" })).toBe(false);
    expect(ok(recordDesignDiagnostic, { ...input, stack: "x" })).toBe(true);
    const { message: _m, ...noMessage } = input;
    expect(ok(recordDesignDiagnostic, noMessage)).toBe(false);
  });

  test("record output is a positive id; list output holds events", () => {
    expect(recordDesignDiagnostic.output.safeParse({ id: 1 }).success).toBe(true);
    expect(recordDesignDiagnostic.output.safeParse({ id: 0 }).success).toBe(false);
    expect(listDesignDiagnostics.output.safeParse({ events: [event] }).success).toBe(true);
    expect(listDesignDiagnostics.output.safeParse({ events: [{ ...event, id: 0 }] }).success).toBe(false);
    expect(ok(listDesignDiagnostics, scope)).toBe(true);
  });
});

test("operation name lists split agent and panel operations", () => {
  expect([...studioStateOperationNames]).toEqual([
    "read_design_memory",
    "write_design_memory",
    "ask_design_question",
    "read_design_answers",
  ]);
  expect([...studioStatePanelOperationNames]).toEqual([
    "list_design_questions",
    "answer_design_question",
    "record_design_diagnostic",
    "list_design_diagnostics",
  ]);
  for (const op of [listDesignQuestions, answerDesignQuestion, recordDesignDiagnostic, listDesignDiagnostics]) {
    expect(op).not.toHaveProperty("agent");
  }
});
