import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { PluginHandlerContext } from "@amble/plugin/server";
import type { DesignService } from "../design-service";
import { createStudioStateStore } from "./store";

const scope = { projectId: "p", workspaceId: "w" };
const context = {} as PluginHandlerContext;
const service = {
  snapshot: async () => ({}),
  read: async () => ({}),
} as unknown as DesignService;

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "amble-design-state-"));
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});
const store = () => createStudioStateStore({ dataDirectory: directory, service });

describe("studio state", () => {
  test("keeps workspace memory per workspace and taste for the person", async () => {
    await store().remember(scope, context, "workspace", "# Project");
    await store().remember(scope, context, "user", "Likes air.");
    expect(await store().memory(scope, context)).toEqual({
      workspace: "# Project",
      user: "Likes air.",
      designSystem: null,
    });
    expect(await store().memory({ ...scope, workspaceId: "other" }, context)).toEqual({
      workspace: "",
      user: "Likes air.",
      designSystem: null,
    });
  });

  test("keeps the design system read from the project until it is unlinked", async () => {
    const system = {
      folder: ".",
      summary: "Two colours.",
      sourceFiles: ["tailwind.config.js"],
      colors: ["#111111"],
      fonts: [],
      spacing: [],
      radius: [],
      shadows: [],
      extractedAt: "2026-01-01T00:00:00.000Z",
    };
    await store().link(scope, context, system);
    expect((await store().memory(scope, context)).designSystem).toEqual(system);
    expect(await store().unlink(scope, context)).toBe(true);
    expect((await store().memory(scope, context)).designSystem).toBeNull();
  });

  test("a question is answered once", async () => {
    const asked = await store().ask(scope, context, {
      artifactId: "landing",
      questions: [{ id: "tone", type: "freeform", prompt: "Which tone?" }],
    });
    const reply = {
      requestId: asked.requestId,
      status: "answered" as const,
      answers: [{ questionId: "tone", value: "calm" }],
    };
    expect((await store().answer(scope, context, reply)).status).toBe("answered");
    await expect(store().answer(scope, context, reply)).rejects.toThrow(
      "LYRE_DESIGN_QUESTION_CLOSED",
    );
  });

  test("counts a repeated failure instead of listing it again", async () => {
    const failure = { level: "error" as const, code: "X", source: "screen", message: "broke" };
    await store().record(scope, context, failure);
    await store().record(scope, context, failure);
    const events = await store().diagnostics(scope, context);
    expect(events).toHaveLength(1);
    expect(events[0]!.count).toBe(2);
  });
});
