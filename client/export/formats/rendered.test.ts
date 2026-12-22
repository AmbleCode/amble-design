import { afterEach, describe, expect, test, vi } from "vitest";
import { encodeBase64 } from "../../../shared/bytes";
import type { ExportContext } from "../registry";
import { pdfFileExportFormat, pngExportFormat } from "./rendered";

function fakeWindow() {
  const saved: Array<{ name: string; parts: unknown[]; type: string }> = [];
  vi.stubGlobal("window", {
    document: {
      createElement: () => ({
        href: "",
        download: "",
        click() {
          saved.push({ name: this.download, parts: [], type: "" });
        },
        remove() {},
      }),
      body: { appendChild() {} },
    },
    URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} },
    Blob: class {
      constructor(
        public parts: unknown[],
        public options: { type: string },
      ) {
        void parts;
      }
    },
    setTimeout: () => 0,
  });
  return saved;
}

function context(extra: Partial<ExportContext> = {}): ExportContext {
  return {
    artifact: { id: "a", title: "Landing", kind: "page" } as ExportContext["artifact"],
    scope: { projectId: "p", workspaceId: "w" },
    html: "<h1>Hi</h1>",
    platform: "web",
    notify: vi.fn(),
    ...extra,
  };
}

const rendered = (extra: Record<string, unknown> = {}) => ({
  format: "png" as const,
  path: "/tmp/out",
  fileName: "landing.png",
  mediaType: "image/png",
  bytes: 2048,
  base64: encodeBase64(new Uint8Array([1, 2, 3])),
  ...extra,
});

afterEach(() => vi.unstubAllGlobals());

describe("rendered export formats", () => {
  test("have distinct ids, orders and hints that name the browser", () => {
    expect(pngExportFormat.id).toBe("png");
    expect(pdfFileExportFormat.id).toBe("pdf-file");
    expect(pdfFileExportFormat.order).toBeLessThan(pngExportFormat.order);
    expect(pngExportFormat.hint?.({ browser: "Google Chrome" })).toContain("Google Chrome");
    expect(pdfFileExportFormat.hint?.({ browser: "Microsoft Edge" })).toContain("Microsoft Edge");
    expect(() => pngExportFormat.hint?.()).not.toThrow();
  });

  test("are hidden without a DOM even when the host can render", () => {
    const capabilities = { render: true, browser: "Chrome" };
    expect(pngExportFormat.available({ platform: "web", capabilities })).toBe(false);
  });

  test("need web, a DOM and a host that reported a browser", () => {
    fakeWindow();
    const capabilities = { render: true, browser: "Chrome" };
    expect(pngExportFormat.available({ platform: "web", capabilities })).toBe(true);
    expect(pngExportFormat.available({ platform: "ios", capabilities })).toBe(false);
    expect(pngExportFormat.available({ platform: "web" })).toBe(false);
    expect(
      pdfFileExportFormat.available({
        platform: "web",
        capabilities: { render: false, browser: null },
      }),
    ).toBe(false);
  });

  test("run does nothing without a DOM", async () => {
    const renderOnServer = vi.fn();
    await expect(
      pngExportFormat.run(context({ renderOnServer: renderOnServer as never })),
    ).resolves.toBeUndefined();
    expect(renderOnServer).not.toHaveBeenCalled();
  });

  test("run without a renderer throws", async () => {
    fakeWindow();
    await expect(pngExportFormat.run(context())).rejects.toThrow();
  });

  test("run asks the host for its own format, saves the file and reports size", async () => {
    const saved = fakeWindow();
    const renderOnServer = vi.fn(async (format: "png" | "pdf") => ({
      ...rendered({ fileName: `landing.${format}` }),
      format,
    }));
    const notify = vi.fn();
    const base = { renderOnServer, notify, renderBrowser: "Google Chrome" };
    await expect(pdfFileExportFormat.run(context(base))).resolves.toEqual({
      fileName: "landing.pdf",
    });
    await expect(pngExportFormat.run(context(base))).resolves.toEqual({
      fileName: "landing.png",
    });
    expect(renderOnServer.mock.calls.map((call) => call[0])).toEqual(["pdf", "png"]);
    expect(saved.map((entry) => entry.name)).toEqual(["landing.pdf", "landing.png"]);
    expect(notify.mock.calls.some((call) => String(call[0]).includes("Google Chrome"))).toBe(true);
    expect(notify.mock.calls.some((call) => String(call[0]).includes("2.0 KB"))).toBe(true);
  });

  test("a bad base64 reply throws and saves nothing", async () => {
    const saved = fakeWindow();
    const renderOnServer = async () => rendered({ base64: "!!!not base64!!!" });
    await expect(
      pngExportFormat.run(context({ renderOnServer: renderOnServer as never })),
    ).rejects.toThrow();
    expect(saved).toEqual([]);
  });
});
