/**
 * Inherited from Open CoDesign (OpenCoworkAI/open-codesign):
 * packages/exporters/src/assets.test.ts at commit 88aaf2aac5741b3b2da0d27fce79a6baa46dde15.
 * Copyright (c) 2026 OpenCoworkAI Contributors. MIT License; full text in
 * ../LICENSE-open-codesign. See docs/test-inheritance.md.
 *
 * Adapted: upstream reads files from disk (`assetBasePath`, `assetRootPath`). Amble's
 * `inlineAssets` and `inlineExportAssets` (./inline-assets) take the design's files as an
 * in-memory map and never touch the disk, so each case builds the same file set as a Map. The
 * upstream collect and archive-rewrite cases belong to a disk exporter Amble does not have and
 * are not copied. Root-relative references (`/assets/...`) are left alone by Amble.
 */
import { describe, expect, it } from "vitest";
import { inlineAssets, inlineExportAssets, type DesignAssets } from "./inline-assets";

const files: DesignAssets = new Map([
  ["assets/logo.svg", { content: "<svg><title>Logo</title></svg>", encoding: "utf8" }],
  ["assets/fonts/demo.woff2", { content: "AQID", encoding: "base64" }],
  [
    "assets/site.css",
    {
      content: '@font-face{src:url("./fonts/demo.woff2")} body{background:url("logo.svg")}',
      encoding: "utf8",
    },
  ],
  [
    "assets/quoted.svg",
    { content: "<svg><title>It's (local)</title></svg>", encoding: "utf8" },
  ],
]);

describe("local exporter assets (upstream cases)", () => {
  it("inlines local HTML and nested CSS assets as data URIs", () => {
    const out = inlineAssets(
      '<link rel="stylesheet" href="assets/site.css"><img src="assets/logo.svg">',
      files,
    );
    expect(out).toContain("data:font/woff2;base64,AQID");
    expect(out).toContain("data:image/svg+xml;charset=utf-8,");
    expect(out).not.toContain("assets/site.css");
    expect(out).not.toContain('src="assets/logo.svg"');
  });

  it("preserves CSS quoting inside JSX style strings", () => {
    const source =
      'function App() { return <div style={{backgroundImage:"url(assets/logo.svg)"}} />; }';
    const out = inlineExportAssets(source, files);
    expect(out).toContain('backgroundImage:"url(data:image/svg+xml;charset=utf-8,');
    expect(out).not.toContain('url("');
    expect(out).toContain(')"}}');
  });

  it.each(['"', "'"])(
    "does not add quotes inside %s JSX strings when it writes a data address",
    (quote) => {
      const source = `function App() { return <div style={{backgroundImage:${quote}url(assets/quoted.svg)${quote}}} />; }`;
      const out = inlineExportAssets(source, files);
      const inner = out.slice(out.indexOf(`:${quote}`) + 2, out.lastIndexOf(`${quote}}}`));
      expect(inner.startsWith("url(data:image/svg+xml;charset=utf-8,")).toBe(true);
      const data = inner.slice("url(".length, inner.lastIndexOf(")"));
      expect(data).not.toContain(quote);
      expect(data).not.toMatch(/[()']/u);
    },
  );

  it("escapes text assets for single-quoted attributes and unquoted CSS URLs", () => {
    const out = inlineExportAssets("<a href='assets/quoted.svg'>x</a>", files);
    expect(out).toContain("It%27s%20%28local%29");
    expect(out.match(/'/gu)).toHaveLength(2);
  });

  it("writes a tag reference into a double-quoted attribute that the data address cannot end", () => {
    const out = inlineAssets("<img src='assets/quoted.svg'>", files);
    expect(out.startsWith('<img src="data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(out.slice(10, -2)).not.toContain('"');
  });

  it("keeps nonlocal and unknown references unchanged", () => {
    const html = '<img src="https://example.com/a.png"><img src="assets/missing.png">';
    expect(inlineAssets(html, files)).toBe(html);
    expect(inlineExportAssets(html, files)).toBe(html);
  });
});
