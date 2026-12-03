import { describe, expect, test } from "vitest";
import {
  COMMENT_MAX_PER_DESIGN,
  COMMENT_MAX_TEXT,
  CommentError,
  addComment,
  commentFileSchema,
  deleteComment,
  editComment,
  emptyCommentFile,
  resolveComment,
  type CommentTarget,
} from "./comments";

const target: CommentTarget = {
  selector: "main > h1",
  tag: "h1",
  snippet: "Build apps",
  point: { x: 0.5, y: 0.25 },
  rect: { left: 10, top: 20, width: 300, height: 40 },
};

function add(
  file = emptyCommentFile(5),
  overrides: Partial<Parameters<typeof addComment>[1]> = {},
) {
  return addComment(file, {
    id: `c${(file.nextNumber + 0xabcdef00).toString(16)}`,
    text: "Make it bigger",
    target,
    author: "person",
    artifactRevision: 3,
    expectedRevision: file.revision,
    now: 100,
    ...overrides,
  });
}

function code(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof CommentError) return error.code;
    throw error;
  }
  return "none";
}

describe("comment model", () => {
  test("adds numbered comments and bumps the revision", () => {
    const first = add();
    const second = add(first);
    expect(second.revision).toBe(3);
    expect(second.comments.map((comment) => comment.number)).toEqual([1, 2]);
    expect(second.nextNumber).toBe(3);
    expect(commentFileSchema.safeParse(second).success).toBe(true);
  });

  test("numbers are never reused after a delete", () => {
    const two = add(add());
    const afterDelete = deleteComment(two, {
      id: two.comments[0].id,
      expectedRevision: two.revision,
    });
    expect(add(afterDelete).comments.map((comment) => comment.number)).toEqual([2, 3]);
  });

  test("rejects a stale revision on every mutation", () => {
    const file = add();
    const id = file.comments[0].id;
    const stale = file.revision - 1;
    expect(code(() => add(file, { expectedRevision: stale }))).toBe(
      "LYRE_DESIGN_COMMENTS_CONFLICT",
    );
    expect(code(() => editComment(file, { id, text: "x", expectedRevision: stale, now: 1 }))).toBe(
      "LYRE_DESIGN_COMMENTS_CONFLICT",
    );
    expect(
      code(() =>
        resolveComment(file, {
          id,
          resolved: true,
          resolution: null,
          expectedRevision: stale,
          now: 1,
        }),
      ),
    ).toBe("LYRE_DESIGN_COMMENTS_CONFLICT");
    expect(code(() => deleteComment(file, { id, expectedRevision: stale }))).toBe(
      "LYRE_DESIGN_COMMENTS_CONFLICT",
    );
  });

  test("validates text and the per-design limit", () => {
    expect(code(() => add(undefined, { text: "   " }))).toBe("LYRE_DESIGN_COMMENT_INVALID");
    expect(code(() => add(undefined, { text: "x".repeat(COMMENT_MAX_TEXT + 1) }))).toBe(
      "LYRE_DESIGN_COMMENT_INVALID",
    );
    let file = emptyCommentFile(1);
    for (let index = 0; index < COMMENT_MAX_PER_DESIGN; index += 1) {
      file = add(file, { id: `c${(0x10000000 + index).toString(16)}` });
    }
    expect(code(() => add(file))).toBe("LYRE_DESIGN_COMMENTS_LIMIT");
  });

  test("normalizes line endings and trims", () => {
    expect(add(undefined, { text: "  a\r\nb  " }).comments[0].text).toBe("a\nb");
  });

  test("resolves with a note, reopens and edits", () => {
    const file = add();
    const id = file.comments[0].id;
    const resolved = resolveComment(file, {
      id,
      resolved: true,
      resolution: "  Enlarged the heading  ",
      expectedRevision: file.revision,
      now: 200,
    });
    expect(resolved.comments[0]).toMatchObject({
      status: "resolved",
      resolvedAt: 200,
      resolution: "Enlarged the heading",
    });
    const reopened = resolveComment(resolved, {
      id,
      resolved: false,
      resolution: "ignored",
      expectedRevision: resolved.revision,
      now: 300,
    });
    expect(reopened.comments[0]).toMatchObject({
      status: "open",
      resolvedAt: null,
      resolution: null,
    });
    const edited = editComment(reopened, {
      id,
      text: "New text",
      expectedRevision: reopened.revision,
      now: 400,
    });
    expect(edited.comments[0]).toMatchObject({ text: "New text", updatedAt: 400, createdAt: 100 });
  });

  test("an unknown comment id is not found", () => {
    const file = add();
    expect(
      code(() => deleteComment(file, { id: "cdeadbeef00", expectedRevision: file.revision })),
    ).toBe("LYRE_DESIGN_COMMENT_NOT_FOUND");
  });

  test("a comment without a target applies to the whole design", () => {
    expect(add(undefined, { target: null }).comments[0].target).toBeNull();
  });
});
