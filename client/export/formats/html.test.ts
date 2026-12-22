import { afterEach, describe, expect, test, vi } from "vitest";
import { encodeBase64 } from "../../../shared/bytes";
import type { ExportContext } from "../registry";
import { htmlExportFormat } from "./html";

function fakeWindow() {
  const downloads: Array<{ name: string; parts: unknown[]; type: string }> = [];
  vi.stubGlobal("window", {
    document: {
      createElement: () => ({
        href: "",
        download: "",
        click() {
          downloads.push({ name: this.download, parts: blobs.at(-1)?.parts ?? [], type: blobs.at(-1)?.type ?? "" });
        },
        remove() {},
      }),
      body: { appendChild() {} },
    },
    URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} },
    Blob: class {
      constructor(parts: unknown[], options: { type: string }) {
        blobs.push({ parts, type: options.type });
      }
    },
    setTimeout: () => 0,
  });
  return downloads;
}

const blobs: Array<{ parts: unknown[]; type: string }> = [];

function context(extra: Partial<ExportContext> = {}): ExportContext {
  return {
    artifact: { id: "a", title: "My Landing Page!", kind: "page" } as ExportContext["artifact"],
    scope: { projectId: "p", workspaceId: "w" },
    html: "<h1>Hi</h1>",
    platform: "web",
    notify: () => {},
    ...extra,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  blobs.length = 0;
});

describe("htmlExportFormat", () => {
  test("is first in the menu and needs a DOM on any platform", () => {
    expect(htmlExportFormat.id).toBe("html");
    expect(htmlExportFormat.order).toBe(10);
    expect(htmlExportFormat.available({ platform: "web" })).toBe(false);
    fakeWindow();
    expect(htmlExportFormat.available({ platform: "web" })).toBe(true);
  });

  test("without a host builder it saves the unsaved source under a slug of the title", async () => {
    const downloads = fakeWindow();
    await expect(htmlExportFormat.run(context())).resolves.toEqual({
      fileName: "my-landing-page.html",
    });
    expect(downloads).toHaveLength(1);
    expect(downloads[0].name).toBe("my-landing-page.html");
    expect(downloads[0].parts).toEqual(["<h1>Hi</h1>"]);
    expect(downloads[0].type).toBe("text/html;charset=utf-8");
  });

  test("a host-built document wins over the source and uses the host's file name", async () => {
    const downloads = fakeWindow();
    const buildDocument = vi.fn(async () => ({
      fileName: "built.html",
      mediaType: "text/html",
      bytes: 3,
      files: 1,
      base64: encodeBase64(new Uint8Array([60, 112, 62])),
    }));
    await expect(htmlExportFormat.run(context({ buildDocument }))).resolves.toEqual({
      fileName: "built.html",
    });
    expect(buildDocument).toHaveBeenCalledWith("html");
    expect(downloads[0].name).toBe("built.html");
    expect(downloads[0].type).toBe("text/html");
  });

  test("an unreadable host reply throws and saves nothing", async () => {
    const downloads = fakeWindow();
    const buildDocument = vi.fn(async () => ({
      fileName: "built.html",
      mediaType: "text/html",
      bytes: 1,
      files: 1,
      base64: "%%%",
    }));
    await expect(htmlExportFormat.run(context({ buildDocument }))).rejects.toThrow();
    expect(downloads).toEqual([]);
  });

  test("does nothing without a DOM", async () => {
    await expect(htmlExportFormat.run(context())).resolves.toBeUndefined();
  });
});
