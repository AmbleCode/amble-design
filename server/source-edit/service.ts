/**
 * `window.codesign.sourceEdits` for the element inspector, following Open CoDesign's
 * source-edits-ipc: the edit is planned from the stored source, committed only if that source is
 * unchanged, and kept in a per-file undo stack. index.html is saved through the design service, so
 * every edit is also a revision in the shared history.
 */
import type { PluginHandlerContext } from "@amble/plugin/server";
import { DESIGN_ENTRY_PATH } from "../../shared/actions/files";
import type { SourceEditMethod } from "../../shared/actions/source-edits";
import type { DesignScope, DesignService } from "../design-service";
import type { DesignFileStore } from "../files/store";
import type { SourceEditCore, SourceEditRequest } from "./core";

const MAX_HISTORY_ENTRIES = 50;
const MAX_SOURCE_BYTES = 2 * 1024 * 1024;
const SOURCE_PATH = /\.(jsx|tsx|html|htm)$/iu;

export interface SourceEditResponse {
  schemaVersion: 1;
  status: string;
  [key: string]: unknown;
}

interface HistoryEntry {
  beforeContent: string;
  afterContent: string;
  beforeHash: string;
  afterHash: string;
}

interface HistoryStack {
  undo: HistoryEntry[];
  redo: HistoryEntry[];
}

interface Source {
  content: string;
  /** Saves `content` only while the file still holds what was read. */
  commit(content: string): Promise<void>;
}

class Rejection extends Error {
  constructor(
    readonly reason: string,
    message: string,
  ) {
    super(message);
  }
}

const rejected = (reason: string, message: string): SourceEditResponse => ({
  schemaVersion: 1,
  status: "rejected",
  reason,
  message,
});

const stale = () =>
  new Rejection("stale-source", "The source changed before commit; no edit was saved.");

/** Store and service errors carry a diagnostic code; keep it and pick the reason the UI knows. */
function failure(error: unknown): SourceEditResponse {
  if (error instanceof Rejection) return rejected(error.reason, error.message);
  const message = error instanceof Error ? error.message : String(error);
  // Scope refusals are not an edit outcome.
  if (message.startsWith("LYRE_DESIGN_SCOPE_DENIED")) throw error;
  if (message.startsWith("LYRE_DESIGN_REVISION_CONFLICT")) return rejected("stale-source", message);
  if (message.startsWith("LYRE_DESIGN_FILE_PATH_INVALID")) return rejected("unsafe-path", message);
  if (/^LYRE_DESIGN_(DOCUMENT|FILE)_TOO_LARGE/u.test(message)) {
    return rejected("unsupported-source", message);
  }
  if (message.startsWith("LYRE_DESIGN_")) return rejected("workspace-error", message);
  return rejected(
    "workspace-error",
    "LYRE_DESIGN_SOURCE_EDIT_FAILED: The source could not be edited. Reload the file and try again.",
  );
}

export interface SourceEditService {
  run(
    scope: DesignScope,
    context: PluginHandlerContext,
    method: SourceEditMethod,
    request: unknown,
  ): Promise<SourceEditResponse>;
}

function requestSchema(planner: SourceEditCore, method: SourceEditMethod) {
  if (method === "inspect") return planner.SourceEditInspectRequestV1;
  if (method === "apply") return planner.SourceEditApplyRequestV1;
  if (method === "applyBatch") return planner.SourceEditApplyBatchRequestV1;
  return planner.SourceEditHistoryRequestV1;
}

export function createSourceEditService(options: {
  service: DesignService;
  files: DesignFileStore;
  core: SourceEditCore | null;
}): SourceEditService {
  const { service, files, core } = options;
  const history = new Map<string, HistoryStack>();
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = queue.then(operation, operation);
    queue = result.catch(() => undefined);
    return result;
  };

  async function open(
    scope: DesignScope,
    context: PluginHandlerContext,
    request: SourceEditRequest,
  ): Promise<Source> {
    const { designId, path } = request;
    if (!SOURCE_PATH.test(path)) {
      throw new Rejection("unsupported-source", "Only JSX, TSX and HTML sources can be edited.");
    }
    let content: string;
    let commit: Source["commit"];
    if (path === DESIGN_ENTRY_PATH) {
      content = (await service.read(scope, context, designId)).html;
      commit = async (next) => {
        // The revision is read first: any later save makes the update below conflict.
        const { revision } = await service.snapshot(scope, context);
        if ((await service.read(scope, context, designId)).html !== content) throw stale();
        if (next === content) return;
        await service.update(scope, context, {
          artifactId: designId,
          html: next,
          expectedRevision: revision,
        });
      };
    } else {
      content = (await files.read(scope, context, designId, path)).content;
      commit = async (next) => {
        if ((await files.read(scope, context, designId, path)).content !== content) throw stale();
        if (next === content) return;
        await files.write(scope, context, designId, path, next);
      };
    }
    if (content.includes("\u0000") || content.includes("�")) {
      throw new Rejection("unsupported-source", "Binary source files are not supported.");
    }
    if (Buffer.byteLength(content) > MAX_SOURCE_BYTES) {
      throw new Rejection(
        "unsupported-source",
        "Source files larger than 2 MiB are not supported.",
      );
    }
    return { content, commit };
  }

  /** A stack only applies while the file still matches its newest entry. */
  function stackFor(scope: DesignScope, request: SourceEditRequest, hash: string): HistoryStack {
    const key = [scope.projectId, scope.workspaceId, request.designId, request.path].join("\0");
    let stack = history.get(key);
    if (!stack) {
      stack = { undo: [], redo: [] };
      history.set(key, stack);
      return stack;
    }
    const undoHead = stack.undo.at(-1);
    const redoHead = stack.redo.at(-1);
    if (undoHead ? undoHead.afterHash !== hash : redoHead && redoHead.beforeHash !== hash) {
      stack.undo = [];
      stack.redo = [];
    }
    return stack;
  }

  function push(entries: HistoryEntry[], entry: HistoryEntry): void {
    if (entries.length >= MAX_HISTORY_ENTRIES) entries.shift();
    entries.push(entry);
  }

  const flags = (stack: HistoryStack) => ({
    canUndo: stack.undo.length > 0,
    canRedo: stack.redo.length > 0,
  });

  async function run(
    planner: SourceEditCore,
    scope: DesignScope,
    context: PluginHandlerContext,
    method: SourceEditMethod,
    raw: unknown,
  ): Promise<SourceEditResponse> {
    const parsed = requestSchema(planner, method).safeParse(raw);
    if (!parsed.success) return rejected("invalid-input", "Invalid source edit request.");
    const request = parsed.data;
    if (request.selectionMode === "source") {
      return rejected(
        "source-mode-removed",
        "Source-list editing has been removed. Select the element in the current preview.",
      );
    }
    const source = await open(scope, context, request);

    if (method === "inspect") {
      if (source.content !== request.expectedContent) {
        return rejected("stale-source", "The preview source changed; reload before editing.");
      }
      const result = planner.analyzeSourceEdit({
        path: request.path,
        source: source.content,
        selectionMode: request.selectionMode,
      });
      if (result.status !== "ready") return result as unknown as SourceEditResponse;
      return {
        ...result,
        schemaVersion: 1,
        ...flags(stackFor(scope, request, result.sourceHash)),
      };
    }

    const currentHash = planner.sha256Hex(source.content);

    if (method === "apply" || method === "applyBatch") {
      const input = { ...(raw as Record<string, unknown>), source: source.content };
      const plan =
        method === "apply" ? planner.planSourceEdit(input) : planner.planSourceEditBatch(input);
      if (plan.status === "rejected") return plan;
      const stack = stackFor(scope, request, currentHash);
      await source.commit(plan.content);
      if (plan.sourceHash !== currentHash) {
        push(stack.undo, {
          beforeContent: source.content,
          afterContent: plan.content,
          beforeHash: currentHash,
          afterHash: plan.sourceHash,
        });
        stack.redo = [];
      }
      return { ...plan, previewRevision: request.previewRevision, ...flags(stack) };
    }

    return travel(planner, scope, method === "undo", request, source, currentHash);
  }

  /** Undo or redo one recorded edit, only over the exact source that edit left. */
  async function travel(
    planner: SourceEditCore,
    scope: DesignScope,
    undo: boolean,
    request: SourceEditRequest,
    source: Awaited<ReturnType<typeof open>>,
    currentHash: string,
  ): Promise<SourceEditResponse> {
    const method = undo ? "undo" : "redo";
    const stack = stackFor(scope, request, currentHash);
    if (currentHash !== request.expectedSourceHash) {
      return rejected(
        "stale-source",
        `The source changed; inspect the current file before ${undo ? "undoing" : "redoing"}.`,
      );
    }
    const entry = (undo ? stack.undo : stack.redo).at(-1);
    if (!entry || (undo ? entry.afterHash : entry.beforeHash) !== currentHash) {
      return rejected(`nothing-to-${method}`, `There is no edit to ${method}.`);
    }
    const content = undo ? entry.beforeContent : entry.afterContent;
    await source.commit(content);
    (undo ? stack.undo : stack.redo).pop();
    push(undo ? stack.redo : stack.undo, entry);
    return {
      schemaVersion: 1,
      status: "applied",
      path: request.path,
      content,
      sourceHash: undo ? entry.beforeHash : entry.afterHash,
      patch: planner.minimalPatch(source.content, content),
      scope: "source-definition",
      previewRevision: request.previewRevision,
      ...flags(stack),
    };
  }

  return {
    async run(scope, context, method, request) {
      if (!core) {
        return rejected(
          "unavailable",
          "LYRE_DESIGN_BUILD_MISSING: Element editing is not included in this build.",
        );
      }
      return enqueue(() => run(core, scope, context, method, request).catch(failure));
    },
  };
}
