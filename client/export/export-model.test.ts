import { describe, expect, test } from "vitest";
import {
  exportFileName,
  exportViewport,
  formatBytes,
  PRINT_DONE_MESSAGE,
  printableDocument,
} from "./export-model";
import { availableExportFormats, EXPORT_FORMATS } from "./registry";

describe("export model", () => {
  test("names files and picks viewports", () => {
    expect(exportFileName("Landing Page!", "md")).toBe("landing-page.md");
    expect(exportFileName("###", "zip")).toBe("design.zip");
    expect(exportViewport("desktop", "page")).toEqual({ width: 1280, height: 800 });
    expect(exportViewport("desktop", "deck")).toEqual({ width: 1280, height: 720 });
    expect(exportViewport("mobile", "page")).toEqual({ width: 390, height: 844 });
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.0 MB");
  });

  test("builds a print document that keeps colours and prints once loaded", () => {
    const doc = printableDocument(
      "<html><head><title>x</title></head><body><h1>Hi</h1></body></html>",
    );
    expect(doc).toContain("print-color-adjust:exact");
    expect(doc).toContain(PRINT_DONE_MESSAGE);
    expect(doc.indexOf("<style>@media print")).toBeLessThan(doc.indexOf("</head>"));
    expect(doc.indexOf("<script>")).toBeLessThan(doc.indexOf("</body>"));
    expect(doc).toContain("<h1>Hi</h1>");
    const fragment = printableDocument("<p>bare</p>");
    expect(fragment).toContain("<p>bare</p>");
    expect(fragment).toContain("print()");
  });

  test("puts the print script after a bundled runtime that mentions </body>", () => {
    const doc = printableDocument(
      '<html><head></head><body><script>const page = "</body>";</scr' + "ipt></body></html>",
    );
    expect(doc).toContain('const page = "</body>";');
    expect(doc.indexOf("print()")).toBeGreaterThan(doc.indexOf("const page"));
  });
});

describe("export availability", () => {
  const ids = (list: { id: string }[]) => list.map((format) => format.id);

  test("native clients are offered only Export to Amble, which needs no file download", () => {
    expect(ids(availableExportFormats("ios"))).toEqual(["lyre"]);
    expect(
      ids(availableExportFormats("android", { render: true, browser: "Google Chrome" })),
    ).toEqual(["lyre"]);
  });

  test("without a DOM even web lists only Export to Amble, because nothing can be saved", () => {
    expect(ids(availableExportFormats("web"))).toEqual(["lyre"]);
  });

  test("registered formats cover every reserved id", () => {
    expect(ids([...EXPORT_FORMATS]).sort()).toEqual([
      "html",
      "lyre",
      "markdown",
      "pdf",
      "pdf-file",
      "png",
      "pptx",
      "tokens-css",
      "tokens-dtcg",
      "tokens-tailwind",
      "zip",
    ]);
    expect(EXPORT_FORMATS.map((format) => format.order)).toEqual(
      EXPORT_FORMATS.map((format) => format.order).sort((a, b) => a - b),
    );
  });
});
