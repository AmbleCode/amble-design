import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  answerDesignQuestion,
  askDesignQuestion,
  DESIGN_MEMORY_MAX,
  listDesignDiagnostics,
  listDesignQuestions,
  readDesignAnswers,
  readDesignMemory,
  recordDesignDiagnostic,
  writeDesignMemory,
} from "../../shared/actions/studio-state";
import { createDesignService, type DesignService } from "../design-service";
import type { DesignActionContext } from "./context";
import { registerStudioStateActions } from "./studio-state";

const scope = { projectId: "p", workspaceId: "w" };
const host = {
  paseo: {
    workspaces: {
      ref: (id: string) => ({ refresh: async () => ({ id, projectId: "p", archivingAt: null }) }),
    },
  },
} as unknown as PluginHandlerContext;

type Handler = (input: unknown, context: unknown) => Promise<unknown>;

let dataDirectory: string;
let service: DesignService;
let handlers: Map<string, Handler>;

function register(extra: Partial<DesignActionContext> = {}) {
  handlers = new Map();
  registerStudioStateActions(
    {
      handle: ((contract: { name: string }, handler: Handler) =>
        handlers.set(contract.name, handler)) as never,
    },
    { service, presets: {} as never, dataDirectory, ...extra },
  );
}
const call = async (
  contract: { name: string; input: { parse(value: unknown): unknown } },
  input: object,
) => (await handlers.get(contract.name)!(contract.input.parse(input), host)) as any;

beforeEach(async () => {
  dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-design-studio-actions-"));
  service = createDesignService({ dataDirectory, now: () => 1_700_000_000_000 });
  const snapshot = await service.snapshot(scope, host);
  await service.create(scope, host, {
    title: "Landing",
    kind: "page",
    html: "<!doctype html><html><body>Hi</body></html>",
    expectedRevision: snapshot.revision,
  });
  register();
});

afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
});

const freeform = { id: "tone", type: "freeform", prompt: "Which tone?" } as const;

describe("studio state actions", () => {
  test("registers all eight operations", () => {
    expect([...handlers.keys()].sort()).toEqual(
      [
        "answer_design_question",
        "ask_design_question",
        "list_design_diagnostics",
        "list_design_questions",
        "read_design_answers",
        "read_design_memory",
        "record_design_diagnostic",
        "write_design_memory",
      ].sort(),
    );
  });

  test("every handler reports missing storage when there is no data directory", async () => {
    register({ dataDirectory: undefined });
    for (const [contract, input] of [
      [readDesignMemory, scope],
      [listDesignQuestions, scope],
      [listDesignDiagnostics, scope],
      [writeDesignMemory, { ...scope, kind: "user", content: "x" }],
    ] as const) {
      await expect(call(contract, input)).rejects.toThrow("LYRE_DESIGN_STORAGE_UNAVAILABLE");
    }
  });

  test("memory input is strict and bounded", () => {
    const parse = (value: unknown) => writeDesignMemory.input.safeParse(value).success;
    expect(parse({ ...scope, kind: "user", content: "ok" })).toBe(true);
    expect(parse({ ...scope, kind: "other", content: "ok" })).toBe(false);
    expect(parse({ ...scope, kind: "user", content: "x".repeat(DESIGN_MEMORY_MAX + 1) })).toBe(
      false,
    );
    expect(parse({ ...scope, kind: "user", content: "ok", extra: 1 })).toBe(false);
    expect(parse({ ...scope, kind: "user", content: "x".repeat(DESIGN_MEMORY_MAX) })).toBe(true);
  });

  test("writes and reads workspace and user memory, and empty content clears it", async () => {
    const saved = await call(writeDesignMemory, { ...scope, kind: "workspace", content: "# Notes" });
    expect(saved).toEqual({ workspace: "# Notes", user: "", designSystem: null });
    await call(writeDesignMemory, { ...scope, kind: "user", content: "Likes air." });
    expect(await call(readDesignMemory, scope)).toEqual({
      workspace: "# Notes",
      user: "Likes air.",
      designSystem: null,
    });
    const cleared = await call(writeDesignMemory, { ...scope, kind: "workspace", content: "" });
    expect(cleared.workspace).toBe("");
  });

  test("a workspace the host no longer lists is refused", async () => {
    const gone = {
      paseo: {
        workspaces: {
          ref: (id: string) => ({
            refresh: async () => ({ id, projectId: "p", archivingAt: 5 }),
          }),
        },
      },
    } as unknown as PluginHandlerContext;
    await expect(
      handlers.get("read_design_memory")!(readDesignMemory.input.parse(scope), gone),
    ).rejects.toThrow();
  });

  test("asks a question, lists it while pending and reads the answer back", async () => {
    const asked = await call(askDesignQuestion, {
      ...scope,
      artifactId: "landing",
      questions: [freeform],
      rationale: "Tone changes the copy.",
    });
    expect(asked).toMatchObject({
      artifactId: "landing",
      status: "pending",
      answers: [],
      rationale: "Tone changes the copy.",
    });
    expect((await call(listDesignQuestions, scope)).requests.map((r: any) => r.requestId)).toEqual(
      [asked.requestId],
    );
    const answered = await call(answerDesignQuestion, {
      ...scope,
      requestId: asked.requestId,
      status: "answered",
      answers: [{ questionId: "tone", value: "calm" }],
    });
    expect(answered.status).toBe("answered");
    expect((await call(listDesignQuestions, scope)).requests).toEqual([]);
    const read = await call(readDesignAnswers, { ...scope, requestId: asked.requestId });
    expect(read.answers).toEqual([{ questionId: "tone", value: "calm" }]);
  });

  test("refuses a question on an unknown design and duplicate question ids", async () => {
    await expect(
      call(askDesignQuestion, { ...scope, artifactId: "missing", questions: [freeform] }),
    ).rejects.toThrow("LYRE_DESIGN_ARTIFACT_NOT_FOUND");
    await expect(
      call(askDesignQuestion, {
        ...scope,
        artifactId: "landing",
        questions: [freeform, { ...freeform, prompt: "Again?" }],
      }),
    ).rejects.toThrow("LYRE_DESIGN_QUESTION_INVALID");
  });

  test("question input validation rejects bad shapes", () => {
    const parse = (questions: unknown) =>
      askDesignQuestion.input.safeParse({ ...scope, artifactId: "landing", questions }).success;
    expect(parse([])).toBe(false);
    expect(parse([{ id: "a", type: "text-options", prompt: "Pick", options: ["only one"] }])).toBe(
      false,
    );
    expect(parse([{ id: "a", type: "text-options", prompt: "Pick", options: ["a", "b"] }])).toBe(
      true,
    );
    expect(parse([{ id: "a", type: "slider", prompt: "Size", min: 0, max: 1, step: 0 }])).toBe(
      false,
    );
    expect(parse([{ id: "a", type: "unknown", prompt: "Size" }])).toBe(false);
    expect(parse(Array.from({ length: 26 }, (_, i) => ({ ...freeform, id: `q${i}` })))).toBe(false);
    expect(
      readDesignAnswers.input.safeParse({ ...scope, requestId: "r", waitSeconds: 26 }).success,
    ).toBe(false);
  });

  test("answering twice, or an unknown request, fails with the defined codes", async () => {
    const asked = await call(askDesignQuestion, {
      ...scope,
      artifactId: "landing",
      questions: [freeform],
    });
    const reply = { ...scope, requestId: asked.requestId, status: "cancelled", answers: [] };
    expect((await call(answerDesignQuestion, reply)).status).toBe("cancelled");
    await expect(call(answerDesignQuestion, reply)).rejects.toThrow("LYRE_DESIGN_QUESTION_CLOSED");
    await expect(
      call(answerDesignQuestion, { ...reply, requestId: "nope" }),
    ).rejects.toThrow("LYRE_DESIGN_QUESTION_NOT_FOUND");
  });

  test("read_design_answers returns pending at once without waiting and errors for an unknown id", async () => {
    const asked = await call(askDesignQuestion, {
      ...scope,
      artifactId: "landing",
      questions: [freeform],
    });
    const started = Date.now();
    const read = await call(readDesignAnswers, { ...scope, requestId: asked.requestId });
    expect(read.status).toBe("pending");
    expect(Date.now() - started).toBeLessThan(400);
    await expect(call(readDesignAnswers, { ...scope, requestId: "nope" })).rejects.toThrow(
      "LYRE_DESIGN_QUESTION_NOT_FOUND",
    );
  });

  test("read_design_answers waits and returns once the person replies", async () => {
    const asked = await call(askDesignQuestion, {
      ...scope,
      artifactId: "landing",
      questions: [freeform],
    });
    const waiting = call(readDesignAnswers, {
      ...scope,
      requestId: asked.requestId,
      waitSeconds: 5,
    });
    setTimeout(() => {
      void call(answerDesignQuestion, {
        ...scope,
        requestId: asked.requestId,
        status: "answered",
        answers: [{ questionId: "tone", value: "bold" }],
      });
    }, 100);
    const read = await waiting;
    expect(read.status).toBe("answered");
    expect(read.answers[0].value).toBe("bold");
  });

  test("diagnostics are recorded, counted when repeated and listed", async () => {
    const failure = { ...scope, level: "warn", code: "C", source: "screen", message: "slow" };
    const first = await call(recordDesignDiagnostic, failure);
    const again = await call(recordDesignDiagnostic, failure);
    expect(again.id).toBe(first.id);
    const other = await call(recordDesignDiagnostic, { ...failure, message: "different" });
    expect(other.id).toBe(first.id + 1);
    const { events } = await call(listDesignDiagnostics, scope);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ code: "C", count: 2, level: "warn" });
  });

  test("diagnostic input rejects an unknown level and oversize messages", () => {
    const base = { ...scope, code: "C", source: "s", message: "m" };
    expect(recordDesignDiagnostic.input.safeParse({ ...base, level: "fatal" }).success).toBe(false);
    expect(
      recordDesignDiagnostic.input.safeParse({ ...base, level: "info", message: "x".repeat(2001) })
        .success,
    ).toBe(false);
  });
});
