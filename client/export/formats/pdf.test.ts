import { afterEach, describe, expect, test, vi } from "vitest";
import { encodeBase64 } from "../../../shared/bytes";
import type { ExportContext } from "../registry";
import { pdfPrintExportFormat } from "./pdf";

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

describe("pdfPrintExportFormat", () => {
  test("is a web-only format that needs a DOM", () => {
    expect(pdfPrintExportFormat.available({ platform: "web" })).toBe(false);
    fakeWindow();
    expect(pdfPrintExportFormat.available({ platform: "web" })).toBe(true);
    expect(pdfPrintExportFormat.available({ platform: "android" })).toBe(false);
  });

  test("prints the unsaved source when the host cannot build a document", async () => {
    const { frames } = fakeWindow();
    const notify = vi.fn();
    await pdfPrintExportFormat.run(context({ notify }));
    expect(frames).toHaveLength(1);
    expect(frames[0].attrs.srcdoc).toContain("<h1>Raw source</h1>");
    expect(notify).toHaveBeenCalledTimes(1);
  });

  test("prints the host-built document instead of the raw source", async () => {
    const { frames } = fakeWindow();
    const built = "<html><body><h1>Built</h1></body></html>";
    const buildDocument = vi.fn(async () => ({
      fileName: "x.html",
      mediaType: "text/html",
      bytes: built.length,
      files: 1,
      base64: encodeBase64(new TextEncoder().encode(built)),
    }));
    await pdfPrintExportFormat.run(context({ buildDocument }));
    expect(buildDocument).toHaveBeenCalledWith("html");
    expect(frames[0].attrs.srcdoc).toContain("<h1>Built</h1>");
    expect(frames[0].attrs.srcdoc).not.toContain("Raw source");
  });

  test("a bad host reply throws and opens no print frame", async () => {
    const { frames } = fakeWindow();
    const buildDocument = vi.fn(async () => ({
      fileName: "x.html",
      mediaType: "text/html",
      bytes: 1,
      files: 1,
      base64: "@@@@",
    }));
    await expect(pdfPrintExportFormat.run(context({ buildDocument }))).rejects.toThrow();
    expect(frames).toHaveLength(0);
  });

  test("does nothing without a DOM", async () => {
    const notify = vi.fn();
    await expect(pdfPrintExportFormat.run(context({ notify }))).resolves.toBeUndefined();
    expect(notify).not.toHaveBeenCalled();
  });
});
