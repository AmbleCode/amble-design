import { z } from "zod";
import { designArtifactIdSchema } from "./design";

/** Per-design review comments. The model is pure; server/comments-store.ts persists it. */
export const COMMENT_MAX_PER_DESIGN = 200;
export const COMMENT_MAX_TEXT = 2000;
export const COMMENT_MAX_NOTE = 500;
export const COMMENT_MAX_SELECTOR = 2000;
export const COMMENT_MAX_SNIPPET = 200;
export const COMMENT_MAX_COORDINATE = 1_000_000;

const coordinate = z.number().finite().min(-COMMENT_MAX_COORDINATE).max(COMMENT_MAX_COORDINATE);
const fraction = z.number().finite().min(0).max(1);

/** Where in the design a comment points. A comment without a target applies to the whole design. */
export const commentTargetSchema = z.strictObject({
  /** CSS path to the element, resolved with querySelector inside the preview. */
  selector: z.string().min(1).max(COMMENT_MAX_SELECTOR),
  tag: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/u),
  /** First words of the element's text, to find it again when the selector no longer matches. */
  snippet: z.string().max(COMMENT_MAX_SNIPPET),
  /** Click position inside the element, 0..1 on each axis. */
  point: z.strictObject({ x: fraction, y: fraction }),
  /** Element box in document pixels when the comment was made. */
  rect: z.strictObject({
    left: coordinate,
    top: coordinate,
    width: coordinate.min(0),
    height: coordinate.min(0),
  }),
  /** The file the element is in, when it is not the page itself. */
  sourcePath: z.string().min(1).max(200).optional(),
  /** Markup of the element and of its parent, cut short, for whoever acts on the comment. */
  outerHTML: z.string().max(4000).optional(),
  parentOuterHTML: z.string().max(4000).optional(),
  /** Where on a video's timeline the comment was pinned. */
  videoAnchor: z
    .strictObject({
      frame: z.number().int().min(0),
      fps: z.number().positive(),
      durationInFrames: z.number().int().positive().optional(),
      sceneName: z.string().min(1).max(120).optional(),
      sceneFrom: z.number().int().min(0).optional(),
      sceneDurationInFrames: z.number().int().positive().optional(),
    })
    .optional(),
});

export const commentSchema = z.strictObject({
  id: z.string().regex(/^c[0-9a-f]{8,16}$/u),
  /** Stable pin number within the design; never reused after a delete. */
  number: z.number().int().min(1),
  text: z.string().min(1).max(COMMENT_MAX_TEXT),
  status: z.enum(["open", "resolved"]),
  author: z.enum(["person", "agent"]),
  target: commentTargetSchema.nullable(),
  /** Design revision that was current when the comment was made. */
  artifactRevision: z.number().int().min(1),
  createdAt: z.number().int().min(0),
  updatedAt: z.number().int().min(0),
  resolvedAt: z.number().int().min(0).nullable(),
  /** What was done about it, written when an agent or a person resolves it. */
  resolution: z.string().max(COMMENT_MAX_NOTE).nullable(),
});

export const commentFileSchema = z.strictObject({
  version: z.literal(1),
  /** Creation time of the artifact these comments belong to; guards against a reused id. */
  artifactCreatedAt: z.number().int().min(0),
  revision: z.number().int().min(1),
  nextNumber: z.number().int().min(1),
  comments: z.array(commentSchema).max(COMMENT_MAX_PER_DESIGN),
});

export const commentTextSchema = z.string().min(1).max(COMMENT_MAX_TEXT);

export type CommentTarget = z.infer<typeof commentTargetSchema>;
export type DesignComment = z.infer<typeof commentSchema>;
export type CommentFile = z.infer<typeof commentFileSchema>;

export const commentArtifactIdSchema = designArtifactIdSchema;

export function emptyCommentFile(artifactCreatedAt: number): CommentFile {
  return { version: 1, artifactCreatedAt, revision: 1, nextNumber: 1, comments: [] };
}

export class CommentError extends Error {
  constructor(
    readonly code:
      | "LYRE_DESIGN_COMMENTS_CONFLICT"
      | "LYRE_DESIGN_COMMENTS_LIMIT"
      | "LYRE_DESIGN_COMMENT_NOT_FOUND"
      | "LYRE_DESIGN_COMMENT_INVALID",
    detail: string,
  ) {
    super(`${code}: ${detail}`);
    this.name = "CommentError";
  }
}

function check(file: CommentFile, expectedRevision: number): void {
  if (file.revision !== expectedRevision) {
    throw new CommentError(
      "LYRE_DESIGN_COMMENTS_CONFLICT",
      `Comments are at revision ${file.revision}, not ${expectedRevision}. List them again.`,
    );
  }
}

function bump(file: CommentFile, comments: DesignComment[], extra: Partial<CommentFile> = {}) {
  return { ...file, ...extra, revision: file.revision + 1, comments };
}

function find(file: CommentFile, id: string): DesignComment {
  const comment = file.comments.find((candidate) => candidate.id === id);
  if (!comment) throw new CommentError("LYRE_DESIGN_COMMENT_NOT_FOUND", "No comment has that id.");
  return comment;
}

export function addComment(
  file: CommentFile,
  input: {
    id: string;
    text: string;
    target: CommentTarget | null;
    author: DesignComment["author"];
    artifactRevision: number;
    expectedRevision: number;
    now: number;
  },
): CommentFile {
  check(file, input.expectedRevision);
  const text = normalizeCommentText(input.text);
  if (file.comments.length >= COMMENT_MAX_PER_DESIGN) {
    throw new CommentError(
      "LYRE_DESIGN_COMMENTS_LIMIT",
      `A design holds at most ${COMMENT_MAX_PER_DESIGN} comments. Delete resolved ones first.`,
    );
  }
  const comment: DesignComment = {
    id: input.id,
    number: file.nextNumber,
    text,
    status: "open",
    author: input.author,
    target: input.target,
    artifactRevision: input.artifactRevision,
    createdAt: input.now,
    updatedAt: input.now,
    resolvedAt: null,
    resolution: null,
  };
  return bump(file, [...file.comments, comment], { nextNumber: file.nextNumber + 1 });
}

export function editComment(
  file: CommentFile,
  input: { id: string; text: string; expectedRevision: number; now: number },
): CommentFile {
  check(file, input.expectedRevision);
  find(file, input.id);
  const text = normalizeCommentText(input.text);
  return bump(
    file,
    file.comments.map((comment) =>
      comment.id === input.id ? { ...comment, text, updatedAt: input.now } : comment,
    ),
  );
}

export function resolveComment(
  file: CommentFile,
  input: {
    id: string;
    resolved: boolean;
    resolution: string | null;
    expectedRevision: number;
    now: number;
  },
): CommentFile {
  check(file, input.expectedRevision);
  find(file, input.id);
  const resolution = input.resolution?.trim() ? input.resolution.trim() : null;
  if (resolution && resolution.length > COMMENT_MAX_NOTE) {
    throw new CommentError("LYRE_DESIGN_COMMENT_INVALID", "The resolution note is too long.");
  }
  return bump(
    file,
    file.comments.map((comment) =>
      comment.id === input.id
        ? {
            ...comment,
            status: input.resolved ? "resolved" : "open",
            resolvedAt: input.resolved ? input.now : null,
            resolution: input.resolved ? resolution : null,
            updatedAt: input.now,
          }
        : comment,
    ),
  );
}

export function deleteComment(
  file: CommentFile,
  input: { id: string; expectedRevision: number },
): CommentFile {
  check(file, input.expectedRevision);
  find(file, input.id);
  return bump(
    file,
    file.comments.filter((comment) => comment.id !== input.id),
  );
}

export function normalizeCommentText(value: string): string {
  const text = value.replace(/\r\n?/gu, "\n").trim();
  if (!text) throw new CommentError("LYRE_DESIGN_COMMENT_INVALID", "A comment needs some text.");
  if (text.length > COMMENT_MAX_TEXT) {
    throw new CommentError(
      "LYRE_DESIGN_COMMENT_INVALID",
      `Comments are limited to ${COMMENT_MAX_TEXT} characters.`,
    );
  }
  return text;
}
