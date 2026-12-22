import { afterEach, describe, expect, test, vi } from "vitest";
import { availableExportFormats, EXPORT_FORMATS } from "./registry";
import { streamDExportFormats } from "./slots/stream-d";

function fakeWindow() {
  vi.stubGlobal("window", {
    document: { createElement: () => ({}), body: { appendChild() {} } },
    URL: { createObjectURL: () => "", revokeObjectURL() {} },
    Blob: class {},
    setTimeout: () => 0,
  });
}

const ids = (list: readonly { id: string }[]) => list.map((format) => format.id);

afterEach(() => vi.unstubAllGlobals());

describe("export registry", () => {
  test("ids are unique and every format has a label", () => {
    expect(new Set(ids(EXPORT_FORMATS)).size).toBe(EXPORT_FORMATS.length);
    for (const format of EXPORT_FORMATS) {
      expect(format.label().trim(), format.id).not.toBe("");
    }
  });

  test("orders are unique, so the menu order is not an accident of sorting", () => {
    const orders = EXPORT_FORMATS.map((format) => format.order);
    expect(new Set(orders).size).toBe(orders.length);
  });

  test("Export to Amble sorts before every file format", () => {
    expect(ids(EXPORT_FORMATS)[0]).toBe("lyre");
    expect(ids(EXPORT_FORMATS)[1]).toBe("html");
  });

  test("every stream D format is registered", () => {
    for (const format of streamDExportFormats) expect(EXPORT_FORMATS).toContain(format);
  });

  test("with a DOM on the web, document formats show but server renders stay hidden", () => {
    fakeWindow();
    const list = ids(availableExportFormats("web"));
    expect(list).toEqual(
      expect.arrayContaining(["lyre", "html", "markdown", "zip", "pdf"]),
    );
    expect(list).not.toContain("png");
    expect(list).not.toContain("pdf-file");
    expect(list).not.toContain("pptx");
  });

  test("a host that can render adds PNG and PDF file, and PPTX only with a slide renderer", () => {
    fakeWindow();
    const capabilities = { render: true, browser: "Chrome" };
    const without = ids(availableExportFormats("web", capabilities));
    expect(without).toEqual(expect.arrayContaining(["png", "pdf-file"]));
    expect(without).not.toContain("pptx");
    const withPptx = ids(
      availableExportFormats("web", { ...capabilities, renderPptx: async () => ({}) as never }),
    );
    expect(withPptx).toContain("pptx");
  });

  test("available formats keep menu order", () => {
    fakeWindow();
    const list = availableExportFormats("web", { render: true, browser: "Chrome" });
    const orders = list.map((format) => format.order);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
  });

  test("native platforms never get the web-only formats, even with a DOM and a renderer", () => {
    fakeWindow();
    const list = ids(availableExportFormats("ios", { render: true, browser: "Chrome" }));
    expect(list).toContain("lyre");
    for (const id of ["markdown", "zip", "pdf", "pdf-file", "png", "pptx"]) {
      expect(list).not.toContain(id);
    }
  });
});
