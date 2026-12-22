import { describe, expect, test } from "vitest";
import { encodeBase64 } from "./bytes";
import { archiveReadme, buildDesignArchive, extractInlineAssets } from "./export-assets";

const png = (bytes: number[] = [1, 2, 3]) =>
  `data:image/png;base64,${encodeBase64(new Uint8Array(bytes))}`;

describe("extractInlineAssets", () => {
  test("moves a base64 attribute asset into assets/images", () => {
    const result = extractInlineAssets(`<img src="${png()}">`);
    expect(result.html).toBe('<img src="assets/images/asset-001.png">');
    expect(result.assets).toHaveLength(1);
    expect(result.assets[0].mime).toBe("image/png");
    expect(result.assets[0].bytes).toEqual(new Uint8Array([1, 2, 3]));
    expect(result.skipped).toBe(0);
  });

  test("handles single quotes and src, href, poster and data-src", () => {
    const html = `<img src='${png([1])}'><a href="${png([2])}"></a><video poster="${png([3])}"></video><i data-src="${png([4])}"></i>`;
    const result = extractInlineAssets(html);
    expect(result.assets).toHaveLength(4);
    expect(result.html).not.toContain("data:");
  });

  test("rewrites CSS url() data URIs with a quoted path", () => {
    const result = extractInlineAssets(`<style>a{background:url(${png()})}</style>`);
    expect(result.html).toBe('<style>a{background:url("assets/images/asset-001.png")}</style>');
  });

  test("the same data URI is stored once", () => {
    const uri = png();
    const result = extractInlineAssets(`<img src="${uri}"><img src="${uri}">`);
    expect(result.assets).toHaveLength(1);
    expect(result.html.match(/asset-001\.png/gu)).toHaveLength(2);
  });

  test("numbers distinct assets in order and picks folders by mime", () => {
    const font = `data:font/woff2;base64,${encodeBase64(new Uint8Array([9]))}`;
    const audio = `data:audio/mpeg;base64,${encodeBase64(new Uint8Array([8]))}`;
    const result = extractInlineAssets(
      `<img src="${png()}"><a href="${font}"></a><audio src="${audio}"></audio>`,
    );
    expect(result.assets.map((a) => a.path)).toEqual([
      "assets/images/asset-001.png",
      "assets/fonts/asset-002.woff2",
      "assets/media/asset-003.mp3",
    ]);
  });

  test("maps jpeg to jpg and svg+xml to svg", () => {
    const jpeg = `data:image/jpeg;base64,${encodeBase64(new Uint8Array([1]))}`;
    const svg = `data:image/svg+xml;base64,${encodeBase64(new TextEncoder().encode("<svg/>"))}`;
    const result = extractInlineAssets(`<img src="${jpeg}"><img src="${svg}">`);
    expect(result.assets.map((a) => a.path.split(".").pop())).toEqual(["jpg", "svg"]);
  });

  test("decodes percent-encoded (non-base64) assets", () => {
    const result = extractInlineAssets(`<img src="data:image/svg+xml,%3Csvg%2F%3E">`);
    expect(result.assets).toHaveLength(1);
    expect(new TextDecoder().decode(result.assets[0].bytes)).toBe("<svg/>");
  });

  test("leaves unsupported types, bad base64, empty data and bad escapes inline and counts them", () => {
    const cases = [
      `data:text/html;base64,${encodeBase64(new Uint8Array([1]))}`,
      "data:image/png;base64,!!!!",
      "data:image/png;base64,",
      "data:image/svg+xml,%E0%A4%A",
    ];
    for (const uri of cases) {
      const html = `<img src="${uri}">`;
      const result = extractInlineAssets(html);
      expect(result.html).toBe(html);
      expect(result.assets).toEqual([]);
      expect(result.skipped).toBe(1);
    }
  });

  test("leaves remote and local references untouched", () => {
    const html = '<img src="https://x.test/a.png"><img src="a.png"><a href="#x">';
    const result = extractInlineAssets(html);
    expect(result.html).toBe(html);
    expect(result.skipped).toBe(0);
  });

  test("avoids names the archive already uses", () => {
    const taken = new Set(["assets/images/asset-001.png"]);
    const result = extractInlineAssets(`<img src="${png()}">`, taken);
    expect(result.assets[0].path).toBe("assets/images/asset-002.png");
  });

  test("an asset over 12 MiB is left inline and counted", () => {
    const big = `data:image/png;base64,${encodeBase64(new Uint8Array(12 * 1024 * 1024 + 1))}`;
    const html = `<img src="${big}">`;
    const result = extractInlineAssets(html);
    expect(result.html).toBe(html);
    expect(result.skipped).toBe(1);
  });

  test("stops extracting after 400 distinct assets", () => {
    const html = Array.from({ length: 402 }, (_, i) => `<img src="${png([i & 255, i >> 8, 7])}">`).join("");
    const result = extractInlineAssets(html);
    expect(result.assets).toHaveLength(400);
    expect(result.skipped).toBe(2);
  });
});

describe("archiveReadme", () => {
  const base = { title: "My page", assets: [], skipped: 0, exportedAt: "2026-12-21" };

  test("states when there are no assets and nothing was skipped", () => {
    const text = archiveReadme(base);
    expect(text).toContain("My page\n=======");
    expect(text).toContain("Exported from Amble Design on 2026-12-21.");
    expect(text).toContain("assets/      None.");
    expect(text).toContain("Every embedded base64 asset was extracted.");
    expect(text.endsWith("\n")).toBe(true);
  });

  test("pluralises assets and skipped counts", () => {
    const asset = { path: "a", mime: "image/png", bytes: new Uint8Array(1) };
    expect(archiveReadme({ ...base, assets: [asset] })).toContain("1 image, font or media file that");
    expect(archiveReadme({ ...base, assets: [asset, asset] })).toContain("2 image, font or media files that");
    expect(archiveReadme({ ...base, skipped: 1 })).toContain("- 1 embedded data: URI was left inline");
    expect(archiveReadme({ ...base, skipped: 3 })).toContain("- 3 embedded data: URIs were left inline");
  });

  test("underline is between 3 and 72 characters", () => {
    expect(archiveReadme({ ...base, title: "x" }).split("\n")[1]).toBe("===");
    expect(archiveReadme({ ...base, title: "x".repeat(100) }).split("\n")[1]).toBe("=".repeat(72));
  });

  test("includes extra lines", () => {
    expect(archiveReadme({ ...base, extra: ["EXTRA LINE"] })).toContain("EXTRA LINE");
  });
});

describe("buildDesignArchive", () => {
  const now = new Date("2026-12-21T10:00:00Z");

  test("a plain export holds index.html, assets and README.txt", () => {
    const archive = buildDesignArchive({ title: "T", html: `<img src="${png()}">`, now });
    expect(archive.files).toEqual(["index.html", "assets/images/asset-001.png", "README.txt"]);
    expect(archive.assetCount).toBe(1);
    expect(archive.skippedAssets).toBe(0);
    expect(archive.bytes.length).toBeGreaterThan(0);
    expect(Array.from(archive.bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
  });

  test("with files it adds the source, manifest, design files and DESIGN.md", () => {
    const files = new Map([["styles.css", new TextEncoder().encode("a{}")]]);
    const archive = buildDesignArchive({
      title: "T",
      html: "<p>x</p>",
      now,
      files,
      designMd: "# Design",
    });
    expect(archive.files).toEqual([
      "index.html",
      "styles.css",
      "DESIGN.md",
      "source/index.html",
      "README.txt",
      "manifest.json",
    ]);
  });

  test("the source path is honoured and document replaces index.html content", () => {
    const archive = buildDesignArchive({
      title: "T",
      html: "<jsx/>",
      document: `<img src="${png()}">`,
      now,
      files: new Map(),
      sourcePath: "App.jsx",
    });
    expect(archive.files).toContain("source/App.jsx");
    expect(archive.assetCount).toBe(1);
  });

  test("a design's own DESIGN.md is kept and no second one is generated", () => {
    const files = new Map([["DESIGN.md", new TextEncoder().encode("own")]]);
    const archive = buildDesignArchive({ title: "T", html: "", now, files, designMd: "# gen" });
    expect(archive.files.filter((f) => f.toLowerCase() === "design.md")).toEqual(["DESIGN.md"]);
  });

  test("generated files that collide with design files are renamed", () => {
    const files = new Map([
      ["README.txt", new Uint8Array([1])],
      ["manifest.json", new Uint8Array([2])],
    ]);
    const archive = buildDesignArchive({ title: "T", html: "", now, files });
    expect(archive.files).toContain("export-README.txt");
    expect(archive.files).toContain("export-manifest.json");
    expect(archive.files.filter((f) => f === "README.txt")).toHaveLength(1);
  });

  test("the manifest lists every file including itself, sorted", () => {
    const files = new Map([["b.css", new Uint8Array([1])]]);
    const archive = buildDesignArchive({ title: "T", html: "", now, files });
    const decoded = new TextDecoder().decode(archive.bytes);
    const start = decoded.indexOf('{\n  "schemaVersion"');
    const manifest = JSON.parse(decoded.slice(start, decoded.indexOf("\n}\n", start) + 2)) as {
      schemaVersion: number;
      generatedAt: string;
      sourcePath: string;
      files: string[];
    };
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.generatedAt).toBe(now.toISOString());
    expect(manifest.sourcePath).toBe("index.html");
    expect(manifest.files).toEqual([...archive.files].sort((a, b) => a.localeCompare(b)));
  });

  test("reports skipped assets", () => {
    const archive = buildDesignArchive({
      title: "T",
      html: '<img src="data:image/png;base64,!!!!">',
      now,
    });
    expect(archive.skippedAssets).toBe(1);
    expect(archive.assetCount).toBe(0);
  });
});
