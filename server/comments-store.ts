import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import {
  addComment,
  commentFileSchema,
  deleteComment,
  editComment,
  emptyCommentFile,
  resolveComment,
  type CommentFile,
  type CommentTarget,
  type DesignComment,
} from "../shared/comments";
import { designArtifactIdSchema, type DesignArtifact, type DesignSnapshot } from "../shared/design";
import type { DesignScope, DesignService } from "./design-service";

/** One file is at most a few hundred KB (200 comments of bounded text); refuse anything bigger. */
const MAX_FILE_BYTES = 1024 * 1024;

export interface CommentsState {
  artifactId: string;
  revision: number;
  comments: DesignComment[];
  commentId?: string;
}

export type CommentStatusFilter = "open" | "resolved" | "all";

export interface CommentStore {
  list(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: { artifactId: string; status?: CommentStatusFilter },
  ): Promise<CommentsState>;
  add(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: {
      artifactId: string;
      text: string;
      target?: CommentTarget | null;
      author?: DesignComment["author"];
      expectedRevision: number;
    },
  ): Promise<CommentsState>;
  update(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: { artifactId: string; commentId: string; text: string; expectedRevision: number },
  ): Promise<CommentsState>;
  resolve(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: {
      artifactId: string;
      commentId: string;
      resolved?: boolean;
      resolution?: string;
      expectedRevision: number;
    },
  ): Promise<CommentsState>;
  remove(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: { artifactId: string; commentId: string; expectedRevision: number },
  ): Promise<CommentsState>;
}

function segment(value: string): string {
  const encoded = encodeURIComponent(value);
  if (!value || value === "." || value === ".." || encoded.length > 180) {
    throw new Error("LYRE_DESIGN_SCOPE_DENIED: Select an active workspace in this project.");
  }
  return encoded;
}

async function writeAtomic(file: string, contents: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  await writeFile(temporary, contents, "utf8");
  await rename(temporary, file);
}

function findArtifact(snapshot: DesignSnapshot, artifactId: string): DesignArtifact {
  const artifact = snapshot.artifacts.find((candidate) => candidate.id === artifactId);
  if (!artifact) throw new Error("LYRE_DESIGN_NOT_FOUND: No design has that id.");
  return artifact;
}

/**
 * Comments for each design, kept as `<data>/<project>/<workspace>/comments/<design>.json`.
 * Nothing is written to project files. Every call first asks the design service for the snapshot,
 * which re-checks that the workspace is active in the project and that the design exists. Writes
 * are serialized and atomic (temporary file, then rename).
 */
export function createCommentStore(options: {
  dataDirectory: string;
  service: Pick<DesignService, "snapshot">;
  now?: () => number;
  newId?: () => string;
}): CommentStore {
  const now = options.now ?? (() => Date.now());
  const newId = options.newId ?? (() => `c${randomUUID().replace(/-/gu, "").slice(0, 12)}`);
  let queue: Promise<unknown> = Promise.resolve();

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const run = queue.then(operation, operation);
    queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  function fileFor(scope: DesignScope, artifactId: string): string {
    if (!designArtifactIdSchema.safeParse(artifactId).success) {
      throw new Error("LYRE_DESIGN_NOT_FOUND: No design has that id.");
    }
    return path.join(
      options.dataDirectory,
      segment(scope.projectId),
      segment(scope.workspaceId),
      "comments",
      `${artifactId}.json`,
    );
  }

  async function load(file: string, artifact: DesignArtifact): Promise<CommentFile> {
    const info = await stat(file).catch(() => null);
    if (!info) return emptyCommentFile(artifact.createdAt);
    if (info.size > MAX_FILE_BYTES) {
      throw new Error("LYRE_DESIGN_COMMENTS_CORRUPT: The comments file is too large to read.");
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(await readFile(file, "utf8"));
    } catch {
      throw new Error("LYRE_DESIGN_COMMENTS_CORRUPT: The comments file is not valid JSON.");
    }
    const checked = commentFileSchema.safeParse(parsed);
    if (!checked.success) {
      throw new Error("LYRE_DESIGN_COMMENTS_CORRUPT: The comments file has an unexpected shape.");
    }
    // A design deleted and recreated under the same id starts without the old comments.
    return checked.data.artifactCreatedAt === artifact.createdAt
      ? checked.data
      : emptyCommentFile(artifact.createdAt);
  }

  function state(
    artifactId: string,
    file: CommentFile,
    extra: { commentId?: string; status?: CommentStatusFilter } = {},
  ): CommentsState {
    const status = extra.status ?? "all";
    return {
      artifactId,
      revision: file.revision,
      comments: file.comments.filter((comment) => status === "all" || comment.status === status),
      ...(extra.commentId ? { commentId: extra.commentId } : {}),
    };
  }

  /** Run one change: check scope and design, load, apply, write atomically, return the state. */
  async function mutate(
    scope: DesignScope,
    context: PluginHandlerContext,
    artifactId: string,
    change: (
      file: CommentFile,
      artifact: DesignArtifact,
    ) => { file: CommentFile; commentId?: string },
  ): Promise<CommentsState> {
    const snapshot = await options.service.snapshot(scope, context);
    const artifact = findArtifact(snapshot, artifactId);
    const target = fileFor(scope, artifactId);
    return enqueue(async () => {
      const current = await load(target, artifact);
      const next = change(current, artifact);
      const serialized = JSON.stringify(commentFileSchema.parse(next.file));
      await writeAtomic(target, serialized);
      return state(artifactId, next.file, { commentId: next.commentId });
    });
  }

  return {
    async list(scope, context, input) {
      const snapshot = await options.service.snapshot(scope, context);
      const artifact = findArtifact(snapshot, input.artifactId);
      const target = fileFor(scope, input.artifactId);
      return enqueue(async () =>
        state(input.artifactId, await load(target, artifact), { status: input.status }),
      );
    },

    add(scope, context, input) {
      return mutate(scope, context, input.artifactId, (file, artifact) => {
        const id = newId();
        return {
          file: addComment(file, {
            id,
            text: input.text,
            target: input.target ?? null,
            author: input.author ?? "person",
            artifactRevision: artifact.revision,
            expectedRevision: input.expectedRevision,
            now: now(),
          }),
          commentId: id,
        };
      });
    },

    update(scope, context, input) {
      return mutate(scope, context, input.artifactId, (file) => ({
        file: editComment(file, {
          id: input.commentId,
          text: input.text,
          expectedRevision: input.expectedRevision,
          now: now(),
        }),
      }));
    },

    resolve(scope, context, input) {
      return mutate(scope, context, input.artifactId, (file) => ({
        file: resolveComment(file, {
          id: input.commentId,
          resolved: input.resolved ?? true,
          resolution: input.resolution ?? null,
          expectedRevision: input.expectedRevision,
          now: now(),
        }),
      }));
    },

    remove(scope, context, input) {
      return mutate(scope, context, input.artifactId, (file) => ({
        file: deleteComment(file, {
          id: input.commentId,
          expectedRevision: input.expectedRevision,
        }),
      }));
    },
  };
}
