import { afterEach, describe, expect, test, vi } from "vitest";
import { encodeBase64 } from "../../../shared/bytes";
import type { ExportContext } from "../registry";
import { pptxExportFormat } from "./pptx";

/** A window that records downloads and the print frame's srcdoc. */
function fakeWindow() {
  const saved: string[] = [];
  const frames: Array<{ attrs: Record<string, string> }> = [];
  vi.stubGlobal("window", {
    document: {
      createElement: (tag: string) =>
        tag === "iframe"
          ? (() => {
              const frame = {
                attrs: {} as Record<string, string>,
                style: {},
                setAttribute(name: string, value: string) {
                  this.attrs[name] = value;
                },
                remove() {},
              };
              frames.push(frame);
              return frame;
            })()
          : {
              href: "",
              download: "",
              click() {
                saved.push(this.download);
              },
              remove() {},
            },
      body: { appendChild() {} },
    },
    URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} },
    Blob: class {},
    setTimeout: () => 7,
    clearTimeout() {},
    addEventListener() {},
    removeEventListener() {},
  });
  return { saved, frames };
}

function context(extra: Partial<ExportContext> = {}): ExportContext {
  return {
    artifact: { id: "a", title: "Landing", kind: "page" } as ExportContext["artifact"],
    scope: { projectId: "p", workspaceId: "w" },
    html: "<h1>Raw source</h1>",
    platform: "web",
    notify: vi.fn(),
    ...extra,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("pptxExportFormat", () => {
  const capabilities = (renderPptx: boolean) => ({
    render: true,
    browser: "Chrome",
    ...(renderPptx ? { renderPptx: async () => ({}) as never } : {}),
  });

  test("is offered only when the host can render slides as well as pictures", () => {
    fakeWindow();
    expect(pptxExportFormat.available({ platform: "web", capabilities: capabilities(true) })).toBe(
      true,
    );
    expect(pptxExportFormat.available({ platform: "web", capabilities: capabilities(false) })).toBe(
      false,
    );
    expect(pptxExportFormat.available({ platform: "web" })).toBe(false);
    expect(pptxExportFormat.available({ platform: "ios", capabilities: capabilities(true) })).toBe(
      false,
    );
  });

  test("the hint names the browser", () => {
    expect(pptxExportFormat.hint?.({ browser: "Microsoft Edge" })).toContain("Microsoft Edge");
  });

  test("saves the deck and returns the host's warnings", async () => {
    const { saved } = fakeWindow();
    const renderPptxOnServer = vi.fn(async () => ({
      fileName: "deck.pptx",
      mediaType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      bytes: 3 * 1024 * 1024,
      slides: 4,
      warnings: ["slide 2 was cropped"],
      base64: encodeBase64(new Uint8Array([9, 9])),
    }));
    const notify = vi.fn();
    const outcome = await pptxExportFormat.run(
      context({ renderPptxOnServer: renderPptxOnServer as never, notify, renderBrowser: "Chrome" }),
    );
    expect(outcome).toEqual({ fileName: "deck.pptx", warnings: ["slide 2 was cropped"] });
    expect(saved).toEqual(["deck.pptx"]);
    expect(notify.mock.calls.some((call) => String(call[0]).includes("3.0 MB"))).toBe(true);
  });

  test("throws without a renderer or on an unreadable file", async () => {
    const { saved } = fakeWindow();
    await expect(pptxExportFormat.run(context())).rejects.toThrow();
    const renderPptxOnServer = vi.fn(async () => ({ base64: "***", fileName: "x" }));
    await expect(
      pptxExportFormat.run(context({ renderPptxOnServer: renderPptxOnServer as never })),
    ).rejects.toThrow();
    expect(saved).toEqual([]);
  });
});
