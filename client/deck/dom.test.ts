import { afterEach, describe, expect, test, vi } from "vitest";
import {
  enterFullscreen,
  isFullscreen,
  isTypingTarget,
  leaveFullscreen,
  onFullscreenExit,
  onWindowKey,
  type KeyLike,
} from "./dom";

afterEach(() => vi.unstubAllGlobals());

describe("isTypingTarget", () => {
  test("text fields and selects own their keys", () => {
    for (const tagName of ["INPUT", "textarea", "Select"]) {
      expect(isTypingTarget({ tagName })).toBe(true);
    }
    expect(isTypingTarget({ tagName: "div", isContentEditable: true })).toBe(true);
  });

  test("other elements and non-objects do not", () => {
    expect(isTypingTarget({ tagName: "BUTTON" })).toBe(false);
    expect(isTypingTarget({ tagName: "div", isContentEditable: false })).toBe(false);
    expect(isTypingTarget({})).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
    expect(isTypingTarget("input")).toBe(false);
  });
});

describe("without a window", () => {
  test("every helper is a safe no-op", async () => {
    expect(onWindowKey(() => {})).toBeTypeOf("function");
    expect(() => onWindowKey(() => {})()).not.toThrow();
    expect(await enterFullscreen()).toBe(false);
    await expect(leaveFullscreen()).resolves.toBeUndefined();
    expect(isFullscreen()).toBe(false);
    expect(onFullscreenExit(() => {})).toBeNull();
  });
});

describe("with a window", () => {
  function stub(doc: Record<string, unknown> = {}) {
    const keyListeners = new Set<(event: KeyLike) => void>();
    const win = {
      document: doc,
      addEventListener: vi.fn((_type: string, listener: (event: KeyLike) => void) =>
        keyListeners.add(listener),
      ),
      removeEventListener: vi.fn((_type: string, listener: (event: KeyLike) => void) =>
        keyListeners.delete(listener),
      ),
    };
    vi.stubGlobal("window", win);
    return { win, keyListeners };
  }

  test("onWindowKey subscribes to keydown and the cleanup removes it", () => {
    const { win, keyListeners } = stub();
    const handler = vi.fn();
    const stop = onWindowKey(handler);
    expect(win.addEventListener).toHaveBeenCalledWith("keydown", handler);
    expect(keyListeners.has(handler)).toBe(true);
    stop();
    expect(keyListeners.has(handler)).toBe(false);
  });

  test("enterFullscreen resolves true, and false when refused or unavailable", async () => {
    const requestFullscreen = vi.fn(async () => {});
    stub({ documentElement: { requestFullscreen } });
    expect(await enterFullscreen()).toBe(true);
    expect(requestFullscreen).toHaveBeenCalledTimes(1);

    stub({
      documentElement: {
        requestFullscreen: async () => {
          throw new Error("denied");
        },
      },
    });
    expect(await enterFullscreen()).toBe(false);

    stub({ documentElement: {} });
    expect(await enterFullscreen()).toBe(false);
  });

  test("leaveFullscreen exits only while fullscreen and swallows failures", async () => {
    const exitFullscreen = vi.fn(async () => {});
    stub({ fullscreenElement: {}, exitFullscreen });
    await leaveFullscreen();
    expect(exitFullscreen).toHaveBeenCalledTimes(1);

    const idle = vi.fn(async () => {});
    stub({ fullscreenElement: null, exitFullscreen: idle });
    await leaveFullscreen();
    expect(idle).not.toHaveBeenCalled();

    stub({
      fullscreenElement: {},
      exitFullscreen: async () => {
        throw new Error("already out");
      },
    });
    await expect(leaveFullscreen()).resolves.toBeUndefined();
  });

  test("isFullscreen follows fullscreenElement", () => {
    stub({ fullscreenElement: {} });
    expect(isFullscreen()).toBe(true);
    stub({ fullscreenElement: null });
    expect(isFullscreen()).toBe(false);
  });

  test("onFullscreenExit fires only once the element is gone", () => {
    const doc: {
      fullscreenElement: unknown;
      handlers: Array<() => void>;
      addEventListener(type: string, listener: () => void): void;
      removeEventListener(type: string, listener: () => void): void;
    } = {
      fullscreenElement: {},
      handlers: [],
      addEventListener(_type, listener) {
        this.handlers.push(listener);
      },
      removeEventListener(_type, listener) {
        this.handlers = this.handlers.filter((entry) => entry !== listener);
      },
    };
    stub(doc);
    const listener = vi.fn();
    const stop = onFullscreenExit(listener)!;
    for (const handler of doc.handlers) handler();
    expect(listener).not.toHaveBeenCalled();
    doc.fullscreenElement = null;
    for (const handler of doc.handlers) handler();
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    expect(doc.handlers).toHaveLength(0);
  });
});
