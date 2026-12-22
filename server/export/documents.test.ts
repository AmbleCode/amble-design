import { describe, expect, test, vi } from "vitest";
import type { ChecksCore } from "../checks/core";
import {
  archiveDocument,
  designAssets,
  isHtmlSource,
  resolveSource,
  selfContainedDocument,
  standaloneDocument,
} from "./documents";

const bytes = (text: string) => new TextEncoder().encode(text);

function fakeCore(reference: string | null = null) {
  const buildStandaloneDocument = vi.fn(
    (source: string, options: { path?: string }) => `DOC[${options.path ?? "jsx"}]:${source}`,
  );
  const core = {
    findArtifactSourceReference: vi.fn(() => reference),
    buildStandaloneDocument,
  } as unknown as ChecksCore;
  return { core, buildStandaloneDocument };
}

describe("isHtmlSource", () => {
  test("pages and fragments are html, components and plain text are not", () => {
    expect(isHtmlSource("<!doctype html><p>x</p>")).toBe(true);
    expect(isHtmlSource("   \n<div>x</div>")).toBe(true);
    expect(isHtmlSource("<section>x</section>")).toBe(true);
    expect(isHtmlSource("<App />")).toBe(false);
    expect(isHtmlSource("<Éclair/>")).toBe(false);
    expect(isHtmlSource("export default function App() {}")).toBe(false);
    expect(isHtmlSource("")).toBe(false);
  });
});

describe("designAssets", () => {
  test("text files keep utf8 content and everything else becomes base64", () => {
    const assets = designAssets(
      new Map([
        ["style.css", bytes("body{}")],
        ["img/logo.png", Uint8Array.from([0, 1, 2, 255])],
      ]),
    );
    expect(assets.get("style.css")).toEqual({ content: "body{}", encoding: "utf8" });
    expect(assets.get("img/logo.png")).toEqual({
      content: Buffer.from([0, 1, 2, 255]).toString("base64"),
      encoding: "base64",
    });
    expect(designAssets(new Map()).size).toBe(0);
  });
});

describe("resolveSource", () => {
  test("a stub page that names an existing file resolves to that file's source", () => {
    const { core } = fakeCore("src/App.jsx");
    const files = new Map([["src/App.jsx", bytes("export default () => null")]]);
    expect(resolveSource(core, "<stub/>", files)).toEqual({
      source: "export default () => null",
      path: "src/App.jsx",
    });
  });

  test("a reference to a file the design does not have falls back to the page itself", () => {
    const { core } = fakeCore("missing.jsx");
    expect(resolveSource(core, "<!doctype html><p>x</p>", new Map())).toEqual({
      source: "<!doctype html><p>x</p>",
      path: "index.html",
    });
  });

  test("without a reference html is index.html and anything else is App.jsx", () => {
    const { core } = fakeCore(null);
    expect(resolveSource(core, "<p>x</p>", new Map()).path).toBe("index.html");
    expect(resolveSource(core, "<App/>", new Map()).path).toBe("App.jsx");
  });
});

describe("documents", () => {
  test("standaloneDocument passes a path only for html sources", () => {
    const { core, buildStandaloneDocument } = fakeCore();
    expect(standaloneDocument(core, "<p>x</p>")).toBe("DOC[index.html]:<p>x</p>");
    expect(standaloneDocument(core, "<App/>")).toBe("DOC[jsx]:<App/>");
    expect(buildStandaloneDocument.mock.calls[1]![1]).toEqual({});
  });

  test("selfContainedDocument writes the design's files into the source before wrapping", () => {
    const { core } = fakeCore();
    const html = '<link rel="stylesheet" href="style.css"><p>x</p>';
    const out = selfContainedDocument(core, html, new Map([["style.css", bytes("p{color:red}")]]));
    expect(out.startsWith("DOC[index.html]:")).toBe(true);
    expect(out).toContain("p{color:red}");
    expect(out).not.toContain('href="style.css"');
  });

  test("selfContainedDocument leaves a source without file references alone", () => {
    const { core } = fakeCore();
    expect(selfContainedDocument(core, "<p>x</p>", new Map())).toBe("DOC[index.html]:<p>x</p>");
  });

  test("archiveDocument makes workspace addresses relative and keeps other addresses", () => {
    const { core } = fakeCore();
    const out = archiveDocument(
      core,
      '<img src="workspace://abc123/img/a.png"><a href="https://example.com/x">x</a><img src=\'workspace://zz/b.png\'>',
    );
    expect(out).toContain('src="img/a.png"');
    expect(out).toContain("src='b.png'");
    expect(out).toContain("https://example.com/x");
    expect(out).not.toContain("workspace://");
  });
});
