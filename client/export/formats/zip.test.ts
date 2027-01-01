import { afterEach, describe, expect, test, vi } from "vitest";
import { encodeBase64 } from "../../../shared/bytes";
import type { ExportContext } from "../registry";
import { zipExportFormat } from "./zip";

const saved: Array<{ name: string; bytes: Uint8Array; type: string }> = [];

function fakeWindow() {
  let last: { parts: unknown[]; type: string } | null = null;
  vi.stubGlobal("window", {
    document: {
      createElement: () => ({
        href: "",
        download: "",
        click() {
          saved.push({
            name: this.download,
            bytes: last?.parts[0] as Uint8Array,
            type: last?.type ?? "",
          });
        },
        remove() {},
      }),
      body: { appendChild() {} },
    },
    URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} },
    Blob: class {
      constructor(parts: unknown[], options: { type: string }) {
        last = { parts, type: options.type };
      }
    },
    setTimeout: () => 0,
  });
}

function context(extra: Partial<ExportContext> = {}): ExportContext {
  return {
    artifact: { id: "a", title: "Brand Kit", kind: "page" } as ExportContext["artifact"],
    scope: { projectId: "p", workspaceId: "w" },
    html: '<html><body><img src="data:image/png;base64,iVBORw0KGgo="></body></html>',
    platform: "web",
    notify: vi.fn(),
    ...extra,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  saved.length = 0;
});

describe("zipExportFormat", () => {
  test("is a web format that needs a DOM", () => {
    expect(zipExportFormat.available({ platform: "web" })).toBe(false);
    fakeWindow();
    expect(zipExportFormat.available({ platform: "web" })).toBe(true);
    expect(zipExportFormat.available({ platform: "ios" })).toBe(false);
  });

  test("builds the archive in the client when the host has no builder", async () => {
    fakeWindow();
    const notify = vi.fn();
    const outcome = await zipExportFormat.run(context({ notify }));
    expect(outcome).toEqual({ fileName: "brand-kit.zip" });
    expect(saved).toHaveLength(1);
    expect(saved[0].type).toBe("application/zip");
    // A ZIP starts with the local file header signature "PK\x03\x04".
    expect(Array.from(saved[0].bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const message = String(notify.mock.calls[0][0]);
    expect(message).toContain("brand-kit.zip");
    expect(message).toMatch(/\d/u);
  });

  test("uses the host's archive, name and file count", async () => {
    fakeWindow();
    const notify = vi.fn();
    const buildDocument = vi.fn(async () => ({
      fileName: "from-host.zip",
      mediaType: "application/zip",
      bytes: 4,
      files: 7,
      base64: encodeBase64(new Uint8Array([0x50, 0x4b, 5, 6])),
    }));
    await expect(zipExportFormat.run(context({ buildDocument, notify }))).resolves.toEqual({
      fileName: "from-host.zip",
    });
    expect(buildDocument).toHaveBeenCalledWith("zip");
    expect(saved[0].name).toBe("from-host.zip");
    expect(String(notify.mock.calls[0][0])).toContain("7");
  });

  test("an unreadable host archive throws and saves nothing", async () => {
    fakeWindow();
    const buildDocument = vi.fn(async () => ({
      fileName: "x.zip",
      mediaType: "application/zip",
      bytes: 1,
      files: 1,
      base64: "~~~",
    }));
    await expect(zipExportFormat.run(context({ buildDocument }))).rejects.toThrow();
    expect(saved).toEqual([]);
  });
});
