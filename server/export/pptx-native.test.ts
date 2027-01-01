import { describe, expect, test, vi } from "vitest";
import { guardLaunch } from "../checks/browser";
import type { ChecksCore } from "../checks/core";
import { inlineDesignFiles, renderEditablePptx, slideSelector } from "./pptx-native";

const bytes = (...values: number[]) => new Uint8Array(values);

describe("inlineDesignFiles", () => {
  test("with no files the html is returned unchanged", () => {
    const html = '<img src="a.png">';
    expect(inlineDesignFiles(html, new Map())).toBe(html);
  });

  test("replaces src, href and poster references, with or without ./, query and hash", () => {
    const files = new Map([
      ["a.png", bytes(1, 2, 3)],
      ["css/site.css", bytes(104, 105)],
      ["clip.mp4", bytes(7)],
    ]);
    const out = inlineDesignFiles(
      `<img src="./a.png?v=2"><link href='css/site.css#x'><video poster="a.png" src="clip.mp4"></video>`,
      files,
    );
    expect(out).toContain('src="data:image/png;base64,AQID"');
    expect(out).toContain("href='data:text/css;base64,aGk='");
    expect(out).toContain('poster="data:image/png;base64,AQID"');
    expect(out).toMatch(/<video poster="[^"]+" src="data:[^;"]+;base64,Bw==">/u);
    expect(out).not.toContain("clip.mp4");
  });

  test("replaces css url() references in quotes or bare and leaves unknown ones", () => {
    const files = new Map([["bg.png", bytes(1, 2, 3)]]);
    const out = inlineDesignFiles(
      "a{background:url(bg.png)}b{background:url( 'bg.png' )}c{background:url(other.png)}",
      files,
    );
    expect(out.match(/url\("data:image\/png;base64,AQID"\)/gu)).toHaveLength(2);
    expect(out).toContain("url(other.png)");
  });

  test("references to files the design does not have, and web addresses, are left alone", () => {
    const files = new Map([["a.png", bytes(1)]]);
    const html = '<img src="missing.png"><img src="https://example.com/a.png"><a href="#top">t</a>';
    expect(inlineDesignFiles(html, files)).toBe(html);
  });
});

describe("slideSelector", () => {
  test("names the selector for each deck convention", () => {
    expect(slideSelector('<div class="slide">a</div><div class="slide">b</div>')).toBe(
      ".slide, .deck-slide, .ppt-slide, .slide-frame",
    );
    expect(slideSelector("<section>a</section>")).toBe("section");
    expect(slideSelector('<div data-screen-label="1">a</div>')).toBe("[data-screen-label]");
  });

  test("a page that is not a deck has no selector", () => {
    expect(slideSelector("<main><p>x</p></main>")).toBeUndefined();
    expect(slideSelector("")).toBeUndefined();
  });
});

function fakeCore(overrides: Partial<ChecksCore> = {}) {
  const launchSlot: { signal?: AbortSignal } = {};
  const renderNativeSlides = vi.fn(async () => [{ width: 1, height: 1 }, { width: 1, height: 1 }]);
  const written: { layout?: string; title?: string } = {};
  class Presentation {
    set layout(value: string) {
      written.layout = value;
    }
    set title(value: string) {
      written.title = value;
    }
    async write() {
      return bytes(80, 75);
    }
  }
  const core = {
    puppeteer: { launch: vi.fn() },
    PptxGenJS: Presentation,
    renderNativeSlides,
    addNativeSlides: vi.fn(() => ["w1"]),
    ...overrides,
  } as unknown as ChecksCore;
  return { core, renderNativeSlides, written, launchSlot };
}

describe("renderEditablePptx", () => {
  test("renders the deck with the slide selector and inlined files and returns the file", async () => {
    const { core, renderNativeSlides, written } = fakeCore();
    const result = await renderEditablePptx(
      {
        executable: "/browser",
        title: "My deck",
        html: '<section><img src="a.png"></section><section>b</section>',
        files: new Map([["a.png", bytes(1, 2, 3)]]),
      },
      core,
    );
    expect(result).toEqual({ bytes: bytes(80, 75), slides: 2, warnings: ["w1"] });
    const [html, options] = renderNativeSlides.mock.calls[0] as unknown as [string, any];
    expect(html).toContain("data:image/png;base64,AQID");
    expect(options).toMatchObject({
      chromePath: "/browser",
      injectTailwind: false,
      slideSelector: "section",
      embedMotionAsGif: true,
    });
    expect(written).toEqual({ layout: "LAYOUT_WIDE", title: "My deck" });
  });

  test("a page without slides passes no selector", async () => {
    const { core, renderNativeSlides } = fakeCore();
    await renderEditablePptx({ executable: "/b", title: "t", html: "<main>x</main>" }, core);
    expect((renderNativeSlides.mock.calls[0] as unknown as [string, object])[1]).not.toHaveProperty(
      "slideSelector",
    );
  });

  test("warnings are limited to 40 entries of 400 characters", async () => {
    const warnings = Array.from({ length: 60 }, () => "w".repeat(500));
    const { core } = fakeCore({ addNativeSlides: () => warnings } as never);
    const result = await renderEditablePptx({ executable: "/b", title: "t", html: "<section/>" }, core);
    expect(result.warnings).toHaveLength(40);
    expect(result.warnings[0]).toHaveLength(400);
  });

  test("failures get the export code, while Amble codes pass through unchanged", async () => {
    const generic = fakeCore({
      renderNativeSlides: async () => {
        throw new Error("x".repeat(900));
      },
    } as never);
    const error = await renderEditablePptx(
      { executable: "/b", title: "t", html: "<section/>" },
      generic.core,
    ).then(
      () => null,
      (reason: Error) => reason,
    );
    expect(error?.message.startsWith("LYRE_DESIGN_EXPORT_FAILED: ")).toBe(true);
    expect(error!.message.length).toBeLessThanOrEqual("LYRE_DESIGN_EXPORT_FAILED: ".length + 500);
    expect((error as Error & { cause?: unknown }).cause).toBeInstanceOf(Error);

    const coded = fakeCore({
      renderNativeSlides: async () => {
        throw new Error("LYRE_DESIGN_CHECK_TIMEOUT: slow");
      },
    } as never);
    await expect(
      renderEditablePptx({ executable: "/b", title: "t", html: "<section/>" }, coded.core),
    ).rejects.toThrow(/^LYRE_DESIGN_CHECK_TIMEOUT: slow$/u);

    const nonError = fakeCore({
      renderNativeSlides: async () => {
        throw "plain string";
      },
    } as never);
    await expect(
      renderEditablePptx({ executable: "/b", title: "t", html: "<section/>" }, nonError.core),
    ).rejects.toThrow("LYRE_DESIGN_EXPORT_FAILED: plain string");
  });

  test("the abort signal of the launch guard is cleared after success and after failure", async () => {
    const ok = fakeCore();
    await renderEditablePptx({ executable: "/b", title: "t", html: "<section/>" }, ok.core);
    expect(guardLaunch(ok.core.puppeteer).signal).toBeUndefined();
    const bad = fakeCore({
      renderNativeSlides: async () => {
        throw new Error("boom");
      },
    } as never);
    await renderEditablePptx({ executable: "/b", title: "t", html: "<section/>" }, bad.core).catch(
      () => undefined,
    );
    expect(guardLaunch(bad.core.puppeteer).signal).toBeUndefined();
  });

  test("a render that outlives the deadline is aborted through the launch guard", async () => {
    vi.useFakeTimers();
    try {
      let seen: AbortSignal | undefined;
      const hung = fakeCore();
      hung.renderNativeSlides.mockImplementation(() => {
        seen = guardLaunch(hung.core.puppeteer).signal;
        return new Promise(() => undefined);
      });
      const pending = renderEditablePptx(
        { executable: "/b", title: "t", html: "<section/>" },
        hung.core,
      ).catch((error: Error) => error);
      await vi.advanceTimersByTimeAsync(26_000);
      const error = await pending;
      expect((error as Error).message).toContain("LYRE_DESIGN_CHECK_TIMEOUT");
      expect(seen?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
