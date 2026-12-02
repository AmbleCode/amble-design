import { describe, expect, test } from "vitest";
import {
  initialSession,
  moveId,
  sessionReducer,
  type SessionAction,
  type SessionState,
} from "./session";

function run(...actions: SessionAction[]): SessionState {
  return actions.reduce(sessionReducer, initialSession);
}

describe("session tabs", () => {
  test("opens a design in a tab and makes it active", () => {
    const state = run({ type: "openDesign", id: "a" }, { type: "openDesign", id: "b" });
    expect(state.openIds).toEqual(["a", "b"]);
    expect(state.active).toEqual({ kind: "design", id: "b" });
  });

  test("opening an open design does not duplicate its tab", () => {
    const state = run({ type: "openDesign", id: "a" }, { type: "openDesign", id: "a" });
    expect(state.openIds).toEqual(["a"]);
  });

  test("closing the active tab activates its neighbour, then the gallery", () => {
    let state = run(
      { type: "openDesign", id: "a" },
      { type: "openDesign", id: "b" },
      { type: "closeDesign", id: "b" },
    );
    expect(state.active).toEqual({ kind: "design", id: "a" });
    state = sessionReducer(state, { type: "closeDesign", id: "a" });
    expect(state.active).toEqual({ kind: "gallery" });
  });

  test("closing a background tab keeps the active one", () => {
    const state = run(
      { type: "openDesign", id: "a" },
      { type: "openDesign", id: "b" },
      { type: "closeDesign", id: "a" },
    );
    expect(state.active).toEqual({ kind: "design", id: "b" });
  });

  test("an artifact id may be called gallery or kit without confusing the view", () => {
    const state = run({ type: "openDesign", id: "gallery" });
    expect(state.active).toEqual({ kind: "design", id: "gallery" });
  });

  test("prune drops tabs for deleted designs and leaves the gallery when the active one is gone", () => {
    const state = run(
      { type: "openDesign", id: "a" },
      { type: "openDesign", id: "b" },
      { type: "prune", ids: ["a"] },
    );
    expect(state.openIds).toEqual(["a"]);
    expect(state.active).toEqual({ kind: "design", id: "a" });
    expect(sessionReducer(state, { type: "prune", ids: [] }).active).toEqual({ kind: "gallery" });
  });

  test("prune with nothing to remove returns the same state", () => {
    const state = run({ type: "openDesign", id: "a" });
    expect(sessionReducer(state, { type: "prune", ids: ["a", "z"] })).toBe(state);
  });
});

describe("session view state", () => {
  test("switching tabs returns to preview and leaves full screen", () => {
    const state = run(
      { type: "openDesign", id: "a" },
      { type: "setMode", mode: "code" },
      { type: "toggleFullscreen" },
      { type: "showGallery" },
    );
    expect(state.mode).toBe("preview");
    expect(state.fullscreen).toBe(false);
  });

  test("changing viewport resets zoom to fit", () => {
    const state = run({ type: "setZoom", zoom: 150 }, { type: "setViewport", viewport: "mobile" });
    expect(state).toMatchObject({ viewport: "mobile", zoom: "fit" });
  });

  test("a kit opens as its own view and closing it goes back to a design", () => {
    const kit = {
      id: "claude",
      name: "Claude",
      path: "system/kit.html",
      html: "<p>kit</p>",
    };
    let state = run({ type: "openDesign", id: "a" }, { type: "openKit", kit });
    expect(state.active).toEqual({ kind: "kit" });
    state = sessionReducer(state, { type: "closeKit" });
    expect(state.active).toEqual({ kind: "design", id: "a" });
    expect(state.kit).toBeNull();
  });

  test("creating a design closes the dialog", () => {
    const state = run({ type: "setCreateOpen", open: true }, { type: "openDesign", id: "a" });
    expect(state.createOpen).toBe(false);
  });
});

describe("session tab ordering, deck and revision view", () => {
  const open = (...ids: string[]): SessionState =>
    run(...ids.map((id): SessionAction => ({ type: "openDesign", id })));

  test("moveId clamps at the ends and ignores unknown ids", () => {
    expect(moveId(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveId(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(moveId(["a", "b", "c"], "a", 5)).toEqual(["b", "c", "a"]);
    expect(moveId(["a", "b"], "x", 1)).toEqual(["a", "b"]);
  });

  test("moving a tab keeps the active design", () => {
    const state = sessionReducer(open("a", "b", "c"), { type: "moveTab", id: "c", delta: -2 });
    expect(state.openIds).toEqual(["c", "a", "b"]);
    expect(state.active).toEqual({ kind: "design", id: "c" });
  });

  test("cycling tabs wraps and starts from the ends when no design is active", () => {
    let state = open("a", "b", "c");
    state = sessionReducer(state, { type: "cycleTab", delta: 1 });
    expect(state.active).toEqual({ kind: "design", id: "a" });
    state = sessionReducer(state, { type: "cycleTab", delta: -1 });
    expect(state.active).toEqual({ kind: "design", id: "c" });
    state = sessionReducer(sessionReducer(state, { type: "showGallery" }), {
      type: "cycleTab",
      delta: 1,
    });
    expect(state.active).toEqual({ kind: "design", id: "a" });
    expect(sessionReducer(initialSession, { type: "cycleTab", delta: 1 })).toBe(initialSession);
  });

  test("slide, presenter and revision view reset when another design takes the stage", () => {
    let state = open("a", "b");
    state = sessionReducer(state, { type: "setSlide", slide: 3 });
    state = sessionReducer(state, { type: "setPresenting", presenting: true });
    state = sessionReducer(state, {
      type: "viewRevision",
      view: { revision: 2, mode: "diff", base: null },
    });
    expect(state).toMatchObject({ slide: 3, presenting: true, revisionView: { revision: 2 } });
    state = sessionReducer(state, { type: "openDesign", id: "b" });
    expect(state).toMatchObject({ slide: 3, presenting: true });
    state = sessionReducer(state, { type: "openDesign", id: "a" });
    expect(state).toMatchObject({ slide: 0, presenting: false, revisionView: null });
  });

  test("closing a revision view and negative slides are safe", () => {
    let state = sessionReducer(open("a"), {
      type: "viewRevision",
      view: { revision: 1, mode: "preview", base: null },
    });
    state = sessionReducer(state, { type: "closeRevision" });
    expect(state.revisionView).toBeNull();
    expect(sessionReducer(state, { type: "closeRevision" })).toBe(state);
    expect(sessionReducer(state, { type: "setSlide", slide: -4 }).slide).toBe(0);
  });

  test("the breakpoints view is a plain toggle that survives switching designs", () => {
    let state = sessionReducer(open("a", "b"), { type: "setBreakpoints", on: true });
    expect(state.breakpoints).toBe(true);
    expect(sessionReducer(state, { type: "setBreakpoints", on: true })).toBe(state);
    state = sessionReducer(state, { type: "openDesign", id: "b" });
    expect(state.breakpoints).toBe(true);
    expect(sessionReducer(state, { type: "setBreakpoints", on: false }).breakpoints).toBe(false);
  });

  test("comparing needs two designs, resets with the design, and drops deleted ones", () => {
    let state = sessionReducer(open("a", "b", "c"), { type: "openDesign", id: "a" });
    state = sessionReducer(state, { type: "setCompare", ids: ["a", "b", "c"] });
    expect(state.compare).toEqual(["a", "b", "c"]);
    expect(sessionReducer(state, { type: "setCompare", ids: ["a"] }).compare).toBeNull();
    expect(sessionReducer(state, { type: "setCompare", ids: null }).compare).toBeNull();
    // A design that was deleted leaves the comparison; one left means no comparison.
    const pruned = sessionReducer(state, { type: "prune", ids: ["a", "b"] });
    expect(pruned.compare).toEqual(["a", "b"]);
    expect(sessionReducer(pruned, { type: "prune", ids: ["a"] }).compare).toBeNull();
    // The same design staying open keeps it; another design taking the stage ends it.
    expect(sessionReducer(state, { type: "openDesign", id: "a" }).compare).toEqual(["a", "b", "c"]);
    state = sessionReducer(state, { type: "openDesign", id: "b" });
    expect(state.compare).toBeNull();
  });
});
