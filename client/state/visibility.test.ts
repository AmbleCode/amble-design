import { afterEach, describe, expect, test, vi } from "vitest";
import { isPageVisible, watchVisibility, type VisibilityReason } from "./visibility";

type Listener = () => void;

function fakeTarget() {
  const listeners = new Map<string, Set<Listener>>();
  return {
    listeners,
    addEventListener(type: string, listener: Listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener(type: string, listener: Listener) {
      listeners.get(type)?.delete(listener);
    },
    emit(type: string) {
      for (const listener of [...(listeners.get(type) ?? [])]) listener();
    },
  };
}

function stubWindow(state: { visibilityState: string }) {
  const doc = fakeTarget();
  Object.defineProperty(doc, "visibilityState", { get: () => state.visibilityState });
  const win = Object.assign(fakeTarget(), { document: doc });
  vi.stubGlobal("window", win);
  return { win, doc };
}

afterEach(() => vi.unstubAllGlobals());

describe("visibility without a window", () => {
  test("the page counts as visible and watching does nothing", () => {
    expect(isPageVisible()).toBe(true);
    const onChange = vi.fn();
    const stop = watchVisibility(onChange);
    expect(onChange).not.toHaveBeenCalled();
    expect(() => stop()).not.toThrow();
  });

  test("an object without addEventListener is not treated as a window", () => {
    vi.stubGlobal("window", { document: { visibilityState: "hidden" } });
    expect(isPageVisible()).toBe(true);
  });
});

describe("visibility with a window", () => {
  test("reads the document visibility state", () => {
    const state = { visibilityState: "hidden" };
    stubWindow(state);
    expect(isPageVisible()).toBe(false);
    state.visibilityState = "visible";
    expect(isPageVisible()).toBe(true);
  });

  test("reports focus, hidden and visible, and stops after cleanup", () => {
    const state = { visibilityState: "visible" };
    const { win, doc } = stubWindow(state);
    const seen: VisibilityReason[] = [];
    const stop = watchVisibility((reason) => seen.push(reason));

    win.emit("focus");
    state.visibilityState = "hidden";
    doc.emit("visibilitychange");
    state.visibilityState = "visible";
    doc.emit("visibilitychange");
    expect(seen).toEqual(["focus", "hidden", "visible"]);

    stop();
    win.emit("focus");
    doc.emit("visibilitychange");
    expect(seen).toHaveLength(3);
    expect(win.listeners.get("focus")?.size).toBe(0);
    expect(doc.listeners.get("visibilitychange")?.size).toBe(0);
  });
});
