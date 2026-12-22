import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { DesignService } from "../design-service";
import { createStudioStateStore } from "./store";

const scope = { projectId: "p", workspaceId: "w" };
const host = {} as PluginHandlerContext;

let directory: string;
let denied = false;
const known = new Set(["landing"]);
const service = {
  snapshot: async () => {
    if (denied) throw new Error("LYRE_DESIGN_SCOPE_DENIED: no");
    return {};
  },
  read: async (_scope: unknown, _context: unknown, id: string) => {
    if (!known.has(id)) throw new Error("LYRE_DESIGN_ARTIFACT_NOT_FOUND: gone");
    return {};
  },
} as unknown as DesignService;

let clock = 1000;
const store = () =>
  createStudioStateStore({ dataDirectory: directory, service, now: () => (clock += 1) });
const folder = () => path.join(directory, "p", "w");
const question = { id: "q", type: "freeform", prompt: "Tone?" } as const;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "amble-design-state-coverage-"));
  denied = false;
  clock = 1000;
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("studio state store (more)", () => {
  test("every operation checks the workspace scope first and writes nothing when denied", async () => {
    denied = true;
    const state = store();
    await expect(state.memory(scope, host)).rejects.toThrow("LYRE_DESIGN_SCOPE_DENIED");
    await expect(state.remember(scope, host, "user", "x")).rejects.toThrow("LYRE_DESIGN_SCOPE_DENIED");
    await expect(state.questions(scope, host)).rejects.toThrow("LYRE_DESIGN_SCOPE_DENIED");
    await expect(state.diagnostics(scope, host)).rejects.toThrow("LYRE_DESIGN_SCOPE_DENIED");
    await expect(state.unlink(scope, host)).rejects.toThrow("LYRE_DESIGN_SCOPE_DENIED");
    await expect(readFile(path.join(directory, "user-memory.md"))).rejects.toThrow();
  });

  test("workspace memory is stored per project and workspace, user memory is shared", async () => {
    const state = store();
    await state.remember(scope, host, "workspace", "A");
    await state.remember({ projectId: "p", workspaceId: "other" }, host, "workspace", "B");
    await state.remember({ projectId: "p2", workspaceId: "w" }, host, "user", "taste");
    expect((await state.memory(scope, host)).workspace).toBe("A");
    expect((await state.memory({ projectId: "p", workspaceId: "other" }, host)).workspace).toBe("B");
    expect((await state.memory(scope, host)).user).toBe("taste");
  });

  test("ids with path characters are encoded and cannot leave the data directory", async () => {
    const evil = { projectId: "../../escape", workspaceId: "a/b" };
    await store().remember(evil, host, "workspace", "x");
    const file = path.join(directory, encodeURIComponent("../../escape"), encodeURIComponent("a/b"), "MEMORY.md");
    expect(await readFile(file, "utf8")).toBe("x");
  });

  test("a corrupt or non-array questions file is read as empty and a new question starts a fresh list", async () => {
    await mkdir(folder(), { recursive: true });
    await writeFile(path.join(folder(), "questions.json"), "{not json");
    const state = store();
    expect(await state.questions(scope, host)).toEqual([]);
    await writeFile(path.join(folder(), "questions.json"), '{"a":1}');
    expect(await state.questions(scope, host)).toEqual([]);
    const asked = await state.ask(scope, host, { artifactId: "landing", questions: [question] });
    expect((await state.questions(scope, host)).map((entry) => entry.requestId)).toEqual([asked.requestId]);
  });

  test("a corrupt linked design system file is treated as not linked", async () => {
    await mkdir(folder(), { recursive: true });
    await writeFile(path.join(folder(), "project-design-system.json"), "oops");
    const state = store();
    expect((await state.memory(scope, host)).designSystem).toBeNull();
    expect(await state.unlink(scope, host)).toBe(false);
  });

  test("only the newest forty questions are kept", async () => {
    await mkdir(folder(), { recursive: true });
    const existing = Array.from({ length: 40 }, (_, i) => ({
      requestId: `old-${i}`,
      artifactId: "landing",
      createdAt: i,
      status: "pending",
      questions: [question],
      answers: [],
    }));
    await writeFile(path.join(folder(), "questions.json"), JSON.stringify(existing));
    const asked = await store().ask(scope, host, { artifactId: "landing", questions: [question] });
    const all = await store().questions(scope, host);
    expect(all).toHaveLength(40);
    expect(all[0]!.requestId).toBe("old-1");
    expect(all.at(-1)!.requestId).toBe(asked.requestId);
  });

  test("a question records its time, optional rationale and starts pending", async () => {
    const plain = await store().ask(scope, host, { artifactId: "landing", questions: [question] });
    expect(plain).toMatchObject({ status: "pending", answers: [], createdAt: expect.any(Number) });
    expect("rationale" in plain).toBe(false);
    const reasoned = await store().ask(scope, host, {
      artifactId: "landing",
      questions: [question],
      rationale: "why",
    });
    expect(reasoned.rationale).toBe("why");
    expect(reasoned.requestId).not.toBe(plain.requestId);
  });

  test("question ids must be unique inside one request and the design must exist", async () => {
    await expect(
      store().ask(scope, host, { artifactId: "landing", questions: [question, question] }),
    ).rejects.toThrow("LYRE_DESIGN_QUESTION_INVALID");
    await expect(
      store().ask(scope, host, { artifactId: "ghost", questions: [question] }),
    ).rejects.toThrow("LYRE_DESIGN_ARTIFACT_NOT_FOUND");
    expect(await store().questions(scope, host)).toEqual([]);
  });

  test("answering stores the answers and a cancelled question cannot be answered later", async () => {
    const asked = await store().ask(scope, host, { artifactId: "landing", questions: [question] });
    const done = await store().answer(scope, host, {
      requestId: asked.requestId,
      status: "cancelled",
      answers: [{ questionId: "q", value: null }],
    });
    expect(done).toMatchObject({ status: "cancelled", answers: [{ questionId: "q", value: null }] });
    await expect(
      store().answer(scope, host, { requestId: asked.requestId, status: "answered", answers: [] }),
    ).rejects.toThrow("LYRE_DESIGN_QUESTION_CLOSED");
    await expect(
      store().answer(scope, host, { requestId: "none", status: "answered", answers: [] }),
    ).rejects.toThrow("LYRE_DESIGN_QUESTION_NOT_FOUND");
  });

  test("diagnostics: ids continue, only the newest 200 are kept, a repeat only counts", async () => {
    await mkdir(folder(), { recursive: true });
    const existing = Array.from({ length: 200 }, (_, i) => ({
      id: i + 1,
      ts: i,
      level: "info",
      code: `C${i}`,
      source: "s",
      message: `m${i}`,
      count: 1,
    }));
    await writeFile(path.join(folder(), "diagnostics.json"), JSON.stringify(existing));
    const state = store();
    const id = await state.record(scope, host, { level: "error", code: "NEW", source: "s", message: "n", stack: "at x" });
    expect(id).toBe(201);
    let events = await state.diagnostics(scope, host);
    expect(events).toHaveLength(200);
    expect(events[0]!.id).toBe(2);
    expect(events.at(-1)).toMatchObject({ id: 201, stack: "at x", count: 1 });
    expect(await state.record(scope, host, { level: "error", code: "NEW", source: "s", message: "n" })).toBe(201);
    events = await state.diagnostics(scope, host);
    expect(events.at(-1)!.count).toBe(2);
    // The same code from a different source is a new event.
    expect(await state.record(scope, host, { level: "error", code: "NEW", source: "other", message: "n" })).toBe(202);
  });

  test("the first diagnostic has id 1 and omits an empty stack", async () => {
    const state = store();
    expect(await state.record(scope, host, { level: "info", code: "A", source: "s", message: "m" })).toBe(1);
    const [event] = await state.diagnostics(scope, host);
    expect("stack" in event!).toBe(false);
    expect(event!.ts).toBeGreaterThan(1000);
  });

  test("concurrent writers do not drop each other's entries", async () => {
    const state = store();
    await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        state.record(scope, host, { level: "info", code: `C${i}`, source: "s", message: "m" }),
      ),
    );
    const events = await state.diagnostics(scope, host);
    expect(events.map((event) => event.id)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
