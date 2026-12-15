import { afterEach, describe, expect, test, vi } from "vitest";
import { encodeBase64 } from "../../../shared/bytes";
import type { ExportContext } from "../registry";
import { htmlExportFormat } from "./html";
import { markdownExportFormat } from "./markdown";
import { zipExportFormat } from "./zip";

/** Just enough of a window to record what would be downloaded. */
function fakeWindow() {
  const saved: string[] = [];
  vi.stubGlobal("window", {
    document: {
      createElement: () => ({
        href: "",
        download: "",
        click() {
          saved.push(this.download);
        },
        remove() {},
      }),
      body: { appendChild() {} },
    },
    URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} },
    Blob: class {},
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
    notify: () => {},
    ...extra,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("document exports", () => {
  test("save what the host built, with the design's files", async () => {
    const saved = fakeWindow();
    const asked: string[] = [];
    const buildDocument: ExportContext["buildDocument"] = async (format) => {
      asked.push(format);
      return {
        fileName: `landing.${format}`,
        mediaType: "application/octet-stream",
        bytes: 1,
        files: 3,
        base64: encodeBase64(new Uint8Array([1])),
      };
    };
    await expect(htmlExportFormat.run(context({ buildDocument }))).resolves.toEqual({
      fileName: "landing.html",
    });
    await expect(zipExportFormat.run(context({ buildDocument }))).resolves.toEqual({
      fileName: "landing.zip",
    });
    expect(asked).toEqual(["html", "zip"]);
    expect(saved).toEqual(["landing.html", "landing.zip"]);
  });

  test("an empty Markdown export is an error the screen shows, not a silent note", () => {
    const saved = fakeWindow();
    const artifact = { id: "a", title: "", kind: "page" } as ExportContext["artifact"];
    expect(() =>
      markdownExportFormat.run(context({ artifact, html: "<div></div>" })),
    ).toThrow(/no text/u);
    expect(saved).toEqual([]);
  });
});
