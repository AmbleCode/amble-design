import { describe, expect, test } from "vitest";
import {
  cleanDraft,
  editDraft,
  keepDraft,
  reconcileDraft,
  reloadDraft,
  type DraftState,
} from "./draft";

describe("reconcileDraft", () => {
  test("starts clean from the document", () => {
    expect(reconcileDraft(null, "a")).toEqual({ value: "a", base: "a", incoming: null });
  });

  test("a clean draft follows an agent edit without a prompt", () => {
    expect(reconcileDraft(cleanDraft("a"), "b")).toEqual({ value: "b", base: "b", incoming: null });
  });

  test("a dirty draft is never clobbered; the agent's copy waits as incoming", () => {
    const mine: DraftState = { value: "mine", base: "a", incoming: null };
    expect(reconcileDraft(mine, "agent")).toEqual({ value: "mine", base: "a", incoming: "agent" });
  });

  test("a dirty draft with an unchanged document stays as it was", () => {
    const mine: DraftState = { value: "mine", base: "a", incoming: "stale" };
    expect(reconcileDraft(mine, "a")).toEqual({ value: "mine", base: "a", incoming: null });
  });

  test("a dirty draft that equals the new document becomes clean", () => {
    expect(reconcileDraft({ value: "same", base: "a" }, "same")).toEqual(cleanDraft("same"));
  });

  test("a stored draft from an earlier session is reconciled against the current document", () => {
    expect(reconcileDraft({ value: "mine", base: "a" }, "later").incoming).toBe("later");
  });
});

describe("draft choices", () => {
  const waiting: DraftState = { value: "mine", base: "a", incoming: "agent" };

  test("reload takes the agent's copy and drops the edits", () => {
    expect(reloadDraft(waiting)).toEqual(cleanDraft("agent"));
  });

  test("keep mine rebases onto the agent's copy and stays dirty against it", () => {
    const kept = keepDraft(waiting);
    expect(kept).toEqual({ value: "mine", base: "agent", incoming: null });
    expect(kept.value).not.toBe("agent");
    // The same agent copy arriving again is not a new conflict.
    expect(reconcileDraft(kept, "agent").incoming).toBeNull();
  });

  test("both are no-ops with nothing incoming", () => {
    const clean = cleanDraft("a");
    expect(reloadDraft(clean)).toBe(clean);
    expect(keepDraft(clean)).toBe(clean);
  });

  test("editing keeps base and incoming", () => {
    expect(editDraft(waiting, "x")).toEqual({ value: "x", base: "a", incoming: "agent" });
  });
});
