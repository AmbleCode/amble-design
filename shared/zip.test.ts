import { crc32 as nodeCrc32 } from "node:zlib";
import { describe, expect, test } from "vitest";
import { decodeBase64, encodeBase64 } from "./bytes";
import { buildDesignArchive, extractInlineAssets } from "./export-assets";
import { createZip, crc32, safeZipPath } from "./zip";

interface ReadEntry {
  name: string;
  data: Uint8Array;
  method: number;
  flags: number;
  crc: number;
}

/** Independent reader: end record, central directory, then each local entry, checking sizes and CRC. */
function readZip(bytes: Uint8Array): ReadEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  expect(end).toBeGreaterThanOrEqual(0);
  const count = view.getUint16(end + 10, true);
  expect(view.getUint16(end + 8, true)).toBe(count);
  const directorySize = view.getUint32(end + 12, true);
  const directoryStart = view.getUint32(end + 16, true);
  expect(directoryStart + directorySize).toBe(end);
  const decoder = new TextDecoder();
  const entries: ReadEntry[] = [];
  let at = directoryStart;
  for (let index = 0; index < count; index += 1) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const compressed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const localOffset = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    expect(view.getUint32(localOffset, true)).toBe(0x04034b50);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    expect(
      decoder.decode(bytes.subarray(localOffset + 30, localOffset + 30 + localNameLength)),
    ).toBe(name);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    expect(compressed).toBe(size);
    const data = bytes.slice(dataStart, dataStart + size);
    expect(view.getUint32(localOffset + 14, true)).toBe(crc);
    entries.push({ name, data, method, flags, crc });
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

describe("crc32", () => {
  test("matches the standard check value and Node's implementation", () => {
    const check = new TextEncoder().encode("123456789");
    expect(crc32(check)).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
    const sample = new Uint8Array(5000).map((_, index) => (index * 31 + 7) % 256);
    expect(crc32(sample)).toBe(nodeCrc32(sample));
  });
});

describe("createZip", () => {
  test("round-trips STORE entries with names, bytes and checksums", () => {
    const binary = new Uint8Array(70_000).map((_, index) => (index * 13) % 251);
    const zip = createZip(
      [
        { path: "index.html", data: "<h1>Zażółć gęślą jaźń</h1>" },
        { path: "assets/images/asset-001.png", data: binary },
        { path: "README.txt", data: "" },
      ],
      { now: new Date(2026, 10, 2, 12, 30, 40) },
    );
    const entries = readZip(zip);
    expect(entries.map((entry) => entry.name)).toEqual([
      "index.html",
      "assets/images/asset-001.png",
      "README.txt",
    ]);
    expect(entries.every((entry) => entry.method === 0 && entry.flags === 0x0800)).toBe(true);
    expect(new TextDecoder().decode(entries[0].data)).toBe("<h1>Zażółć gęślą jaźń</h1>");
    expect(entries[1].data).toEqual(binary);
    expect(entries[1].crc).toBe(nodeCrc32(binary));
    expect(entries[2].data.length).toBe(0);
  });

  test("rejects unsafe and duplicate paths and empty archives", () => {
    for (const path of ["../x", "/abs", "a//b", "a/./b", "C:\\x", "", "a/../b"]) {
      expect(() => safeZipPath(path)).toThrow(/LYRE_DESIGN_ZIP_PATH_INVALID/u);
    }
    expect(() =>
      createZip([
        { path: "a.txt", data: "1" },
        { path: "A.txt", data: "2" },
      ]),
    ).toThrow(/Duplicate/u);
    expect(() => createZip([])).toThrow(/LYRE_DESIGN_ZIP_LIMIT/u);
  });
});

describe("base64", () => {
  test("round-trips every length and rejects non-base64", () => {
    for (let length = 0; length < 12; length += 1) {
      const bytes = new Uint8Array(length).map((_, index) => index * 37 + 5);
      expect(decodeBase64(encodeBase64(bytes))).toEqual(bytes);
    }
    expect(decodeBase64("%%%")).toBeNull();
    expect(decodeBase64("A")).toBeNull();
  });
});

describe("extractInlineAssets", () => {
  const png = encodeBase64(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]));
  const html = [
    `<img src="data:image/png;base64,${png}" alt="a">`,
    `<img src='data:image/png;base64,${png}'>`,
    `<div style="background:url(data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27x%27%2F%3E)"></div>`,
    `<style>@font-face{src:url("data:font/woff2;base64,AAECAw==")}</style>`,
    `<a href="data:text/html;base64,PGI+">x</a>`,
    `<img src="https://example.com/remote.png">`,
  ].join("\n");

  test("moves assets into files, reuses identical ones and leaves other data URIs alone", () => {
    const result = extractInlineAssets(html);
    expect(result.assets.map((asset) => asset.path)).toEqual([
      "assets/images/asset-001.png",
      "assets/images/asset-002.svg",
      "assets/fonts/asset-003.woff2",
    ]);
    expect(result.html).toContain('src="assets/images/asset-001.png"');
    expect(result.html).toContain("src='assets/images/asset-001.png'");
    expect(result.html).toContain('url("assets/images/asset-002.svg")');
    expect(result.html).toContain('url("assets/fonts/asset-003.woff2")');
    expect(result.html).toContain("data:text/html;base64,PGI+");
    expect(result.html).toContain("https://example.com/remote.png");
    expect(result.skipped).toBe(1);
    expect(new TextDecoder().decode(result.assets[1].bytes)).toBe("<svg xmlns='x'/>");
  });
});

describe("buildDesignArchive", () => {
  test("produces index.html, assets and a README", () => {
    const archive = buildDesignArchive({
      title: "Launch page",
      html: html(),
      now: new Date(2026, 10, 2, 9, 0, 0),
    });
    const entries = readZip(archive.bytes);
    expect(entries.map((entry) => entry.name)).toEqual([
      "index.html",
      "assets/images/asset-001.png",
      "README.txt",
    ]);
    expect(archive.assetCount).toBe(1);
    const readme = new TextDecoder().decode(entries[2].data);
    expect(readme).toContain("Launch page");
    expect(readme).toContain("2026-11-02");
    expect(new TextDecoder().decode(entries[0].data)).toContain("assets/images/asset-001.png");
  });

  test("adds the design's files, DESIGN.md, the source and a manifest", () => {
    const archive = buildDesignArchive({
      title: "Launch page",
      html: "function App() { return null }",
      document: html(),
      sourcePath: "App.jsx",
      designMd: "# Brand",
      files: new Map<string, Uint8Array>([
        ["styles.css", new TextEncoder().encode("h1{color:red}")],
        ["assets/images/asset-001.png", new Uint8Array([9])],
        ["README.txt", new TextEncoder().encode("mine")],
      ]),
      now: new Date(2026, 10, 2, 9, 0, 0),
    });
    const entries = new Map(
      readZip(archive.bytes).map((entry) => [entry.name, new TextDecoder().decode(entry.data)]),
    );
    expect([...entries.keys()].sort()).toEqual([
      "DESIGN.md",
      "README.txt",
      "assets/images/asset-001.png",
      "assets/images/asset-002.png",
      "export-README.txt",
      "index.html",
      "manifest.json",
      "source/App.jsx",
      "styles.css",
    ]);
    expect(entries.get("README.txt")).toBe("mine");
    expect(entries.get("index.html")).toContain("assets/images/asset-002.png");
    expect(entries.get("source/App.jsx")).toBe("function App() { return null }");
    expect(JSON.parse(entries.get("manifest.json")!).files).toEqual(
      [...entries.keys()].sort((left, right) => left.localeCompare(right)),
    );
  });

  test("keeps the design's own DESIGN.md over the workspace one", () => {
    const archive = buildDesignArchive({
      title: "Own",
      html: "<h1>x</h1>",
      designMd: "# Workspace",
      files: new Map([["DESIGN.md", new TextEncoder().encode("# Design")]]),
    });
    expect(archive.files.filter((path) => path.endsWith("DESIGN.md"))).toEqual(["DESIGN.md"]);
  });

  function html() {
    return `<body><img src="data:image/png;base64,${encodeBase64(new Uint8Array([1, 2, 3, 4]))}"></body>`;
  }
});
