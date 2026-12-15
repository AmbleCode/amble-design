import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import type { ProjectDesignSystem } from "../../shared/actions/project";
import type {
  DesignDiagnostic,
  DesignMemory,
  DesignQuestionRequest,
} from "../../shared/actions/studio-state";
import type { DesignScope, DesignService } from "../design-service";

const QUESTIONS_KEPT = 40;
const DIAGNOSTICS_KEPT = 200;

export function createStudioStateStore(options: {
  dataDirectory: string;
  service: DesignService;
  now?: () => number;
}) {
  const now = options.now ?? Date.now;
  let queue: Promise<unknown> = Promise.resolve();
  /** One change at a time, so two writers cannot drop each other's entry. */
  function enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = queue.then(work, work);
    queue = result.catch(() => undefined);
    return result;
  }
  async function directory(scope: DesignScope, context: PluginHandlerContext) {
    // Listing the workspace's designs is the scope check.
    await options.service.snapshot(scope, context);
    return path.join(
      options.dataDirectory,
      encodeURIComponent(scope.projectId),
      encodeURIComponent(scope.workspaceId),
    );
  }
  const read = (file: string) => readFile(file, "utf8").catch(() => null);
  async function write(file: string, content: string) {
    await mkdir(path.dirname(file), { recursive: true });
    const temporary = `${file}.${randomUUID()}.tmp`;
    await writeFile(temporary, content, "utf8");
    await rename(temporary, file);
  }
  async function readList<T>(file: string): Promise<T[]> {
    const raw = await read(file);
    if (raw === null) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  const userMemoryFile = path.join(options.dataDirectory, "user-memory.md");

  async function linked(folder: string): Promise<ProjectDesignSystem | null> {
    const raw = await read(path.join(folder, "project-design-system.json"));
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as ProjectDesignSystem;
    } catch {
      return null;
    }
  }

  async function memory(folder: string): Promise<DesignMemory> {
    return {
      workspace: (await read(path.join(folder, "MEMORY.md"))) ?? "",
      user: (await read(userMemoryFile)) ?? "",
      designSystem: await linked(folder),
    };
  }

  return {
    async memory(scope: DesignScope, context: PluginHandlerContext) {
      return memory(await directory(scope, context));
    },
    async remember(
      scope: DesignScope,
      context: PluginHandlerContext,
      kind: "workspace" | "user",
      content: string,
    ) {
      const folder = await directory(scope, context);
      return enqueue(async () => {
        await write(kind === "user" ? userMemoryFile : path.join(folder, "MEMORY.md"), content);
        return memory(folder);
      });
    },
    async link(scope: DesignScope, context: PluginHandlerContext, system: ProjectDesignSystem) {
      const folder = await directory(scope, context);
      return enqueue(async () => {
        await write(path.join(folder, "project-design-system.json"), JSON.stringify(system));
        return system;
      });
    },
    async unlink(scope: DesignScope, context: PluginHandlerContext) {
      const folder = await directory(scope, context);
      return enqueue(async () => {
        const present = (await linked(folder)) !== null;
        await rm(path.join(folder, "project-design-system.json"), { force: true });
        return present;
      });
    },
    async ask(
      scope: DesignScope,
      context: PluginHandlerContext,
      input: Pick<DesignQuestionRequest, "artifactId" | "questions" | "rationale">,
    ) {
      const folder = await directory(scope, context);
      await options.service.read(scope, context, input.artifactId);
      if (new Set(input.questions.map((entry) => entry.id)).size !== input.questions.length) {
        throw new Error("LYRE_DESIGN_QUESTION_INVALID: Give each question its own id.");
      }
      const request: DesignQuestionRequest = {
        requestId: randomUUID(),
        artifactId: input.artifactId,
        createdAt: now(),
        status: "pending",
        questions: input.questions,
        ...(input.rationale ? { rationale: input.rationale } : {}),
        answers: [],
      };
      const file = path.join(folder, "questions.json");
      return enqueue(async () => {
        const all = [...(await readList<DesignQuestionRequest>(file)), request];
        await write(file, JSON.stringify(all.slice(-QUESTIONS_KEPT)));
        return request;
      });
    },
    async questions(scope: DesignScope, context: PluginHandlerContext) {
      const folder = await directory(scope, context);
      return readList<DesignQuestionRequest>(path.join(folder, "questions.json"));
    },
    async answer(
      scope: DesignScope,
      context: PluginHandlerContext,
      input: Pick<DesignQuestionRequest, "requestId" | "answers"> & {
        status: "answered" | "cancelled";
      },
    ) {
      const folder = await directory(scope, context);
      const file = path.join(folder, "questions.json");
      return enqueue(async () => {
        const all = await readList<DesignQuestionRequest>(file);
        const found = all.find((entry) => entry.requestId === input.requestId);
        if (!found) throw new Error("LYRE_DESIGN_QUESTION_NOT_FOUND: No such question.");
        if (found.status !== "pending") {
          throw new Error("LYRE_DESIGN_QUESTION_CLOSED: That question was already answered.");
        }
        found.status = input.status;
        found.answers = input.answers;
        await write(file, JSON.stringify(all));
        return found;
      });
    },
    async record(
      scope: DesignScope,
      context: PluginHandlerContext,
      input: Omit<DesignDiagnostic, "id" | "ts" | "count">,
    ) {
      const folder = await directory(scope, context);
      const file = path.join(folder, "diagnostics.json");
      return enqueue(async () => {
        const all = await readList<DesignDiagnostic>(file);
        const last = all.at(-1);
        const { level, code, source, message, stack } = input;
        // The same failure again only counts, so a loop cannot push everything else out.
        if (last && last.code === code && last.source === source && last.message === message) {
          last.count += 1;
          last.ts = now();
        } else {
          all.push({
            id: (last?.id ?? 0) + 1,
            ts: now(),
            level,
            code,
            source,
            message,
            ...(stack ? { stack } : {}),
            count: 1,
          });
        }
        await write(file, JSON.stringify(all.slice(-DIAGNOSTICS_KEPT)));
        return all.at(-1)!.id;
      });
    },
    async diagnostics(scope: DesignScope, context: PluginHandlerContext) {
      const folder = await directory(scope, context);
      return readList<DesignDiagnostic>(path.join(folder, "diagnostics.json"));
    },
  };
}
