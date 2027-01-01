import { describe, expect, test, vi } from "vitest";
import { PRINT_DONE_MESSAGE } from "./export-model";
import type { ExportBrowser, ExportFrame } from "./browser";
import { printDesign } from "./print";

function fakeBrowser() {
  const frame = {
    style: {} as Record<string, string | number>,
    attrs: {} as Record<string, string>,
    removed: false,
    contentWindow: { id: "frame-window" },
    setAttribute(name: string, value: string) {
      this.attrs[name] = value;
    },
    remove() {
      this.removed = true;
    },
  };
  const appended: unknown[] = [];
  let listener: ((event: { source: unknown; data: unknown }) => void) | null = null;
  let timer: (() => void) | null = null;
  const cleared: number[] = [];
  const browser = {
    document: {
      createElement: () => frame as unknown as ExportFrame,
      body: { appendChild: (element: unknown) => appended.push(element) },
    },
    setTimeout: vi.fn((callback: () => void) => {
      timer = callback;
      return 42;
    }),
    clearTimeout: vi.fn((handle: number) => cleared.push(handle)),
    addEventListener: vi.fn((_type: string, next: typeof listener) => {
      listener = next;
    }),
    removeEventListener: vi.fn((_type: string, next: unknown) => {
      if (listener === next) listener = null;
    }),
  } as unknown as ExportBrowser;
  return {
    browser,
    frame,
    appended,
    cleared,
    message: (event: { source: unknown; data: unknown }) => listener?.(event),
    fireTimer: () => timer?.(),
    hasListener: () => listener !== null,
  };
}

describe("printDesign", () => {
  test("loads the design into a hidden, sandboxed frame without a same-origin grant", () => {
    const fake = fakeBrowser();
    printDesign(fake.browser, "<h1>Hello</h1>");
    expect(fake.appended).toEqual([fake.frame]);
    expect(fake.frame.attrs.sandbox).toBe("allow-scripts allow-modals");
    expect(fake.frame.attrs.sandbox).not.toContain("allow-same-origin");
    expect(fake.frame.attrs["aria-hidden"]).toBe("true");
    expect(fake.frame.style.visibility).toBe("hidden");
    expect(fake.frame.style.left).toBe("-10000px");
    expect(fake.frame.attrs.srcdoc).toContain("<h1>Hello</h1>");
    expect(fake.frame.attrs.srcdoc).toContain(PRINT_DONE_MESSAGE);
  });

  test("removes the frame and listener when the frame reports it is done", () => {
    const fake = fakeBrowser();
    printDesign(fake.browser, "<p>x</p>");
    fake.message({ source: fake.frame.contentWindow, data: { type: PRINT_DONE_MESSAGE } });
    expect(fake.frame.removed).toBe(true);
    expect(fake.hasListener()).toBe(false);
    expect(fake.cleared).toEqual([42]);
  });

  test("ignores messages from another window or with another type", () => {
    const fake = fakeBrowser();
    printDesign(fake.browser, "<p>x</p>");
    fake.message({ source: { id: "other" }, data: { type: PRINT_DONE_MESSAGE } });
    fake.message({ source: fake.frame.contentWindow, data: { type: "something-else" } });
    fake.message({ source: fake.frame.contentWindow, data: null });
    fake.message({ source: fake.frame.contentWindow, data: "text" });
    expect(fake.frame.removed).toBe(false);
    expect(fake.hasListener()).toBe(true);
  });

  test("the backstop timer removes the frame after ten minutes", () => {
    const fake = fakeBrowser();
    printDesign(fake.browser, "<p>x</p>");
    expect(fake.browser.setTimeout).toHaveBeenCalledWith(expect.any(Function), 10 * 60_000);
    fake.fireTimer();
    expect(fake.frame.removed).toBe(true);
    expect(fake.hasListener()).toBe(false);
  });
});
