import { mkdir, mkdtemp, readFile, readdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  exportDesign,
  exportDesignDocument,
  exportDesignPptx,
  getExportCapabilities,
} from "../../shared/actions/stream-d";
import { decodeBase64 } from "../../shared/bytes";
import { ISOLATION_ARGS } from "../checks/browser";
import type { ChecksCore, ExporterOptions, LaunchOptions } from "../checks/core";
import { browserCandidates, findBrowser, type BrowserInfo } from "./browser";
import { pruneExports, renderDesign, renderSlideImages } from "./render";
import { createExportService } from "./service";
import { EXPORT_FILE_FORMATS, exportDesignFile } from "../../shared/actions/export-file";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const PDF = new TextEncoder().encode("%PDF-1.4\n%%EOF");
const browser: BrowserInfo = { executable: "/fake/chrome", name: "Fake Chrome" };

interface FakeOptions {
  write?: Uint8Array | null;
  hang?: boolean;
  fail?: boolean;
  /** What the rendered page reports as its slide boxes. */
  boxes?: { x: number; y: number; width: number; height: number }[];
}

/** The bundled upstream logic, faked: exporters write bytes and every launch is recorded. */
function fakeCore(options: FakeOptions = {}) {
  const launches: LaunchOptions[] = [];
  const exported: { source: string; options: ExporterOptions }[] = [];
  const pages: string[] = [];
  const core = {
    puppeteer: {
      launch: async (launch: LaunchOptions) => {
        launches.push(launch);
        return {
          newPage: async () => ({
            setViewport: async () => {},
            setContent: async (html: string) => void pages.push(html),
            evaluate: async (script: string) =>
              script.includes("getBoundingClientRect") ? (options.boxes ?? []) : true,
            screenshot: async () => PNG,
          }),
          close: async () => {},
          process: () => null,
        };
      },
    },
    buildStandaloneDocument: (source: string) => `<!doctype html>${source}`,
    findArtifactSourceReference: (source: string) =>
      /artifact source lives in (\S+)/u.exec(source)?.[1] ?? null,
    exportPng: exporter(PNG),
    exportPdf: exporter(PDF),
  };
  function exporter(bytes: Uint8Array): ChecksCore["exportPng"] {
    return async (source: string, destination: string, exportOptions: ExporterOptions) => {
      exported.push({ source, options: exportOptions });
      if (options.fail) throw new Error("PNG export failed: Failed to launch the browser process");
      await core.puppeteer.launch({
        executablePath: exportOptions.chromePath,
        args: ["--no-sandbox", "--remote-debugging-port=0", "--disable-web-security"],
      });
      if (options.hang) await new Promise(() => {});
      if (options.write !== null) await writeFile(destination, options.write ?? bytes);
    };
  }
  return { core: core as unknown as ChecksCore, launches, exported, pages };
}

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "amble-design-export-"));
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("browser discovery", () => {
  test("lists platform-specific candidates and honours the explicit override first", () => {
    const win = browserCandidates("win32", {
      PROGRAMFILES: "C:\\Program Files",
      "PROGRAMFILES(X86)": "C:\\Program Files (x86)",
      LOCALAPPDATA: "C:\\Users\\a\\AppData\\Local",
      LYRE_DESIGN_BROWSER: "D:\\tools\\chrome.exe",
    });
    expect(win[0]).toEqual({ executable: "D:\\tools\\chrome.exe", name: "chrome" });
    expect(win.map((item) => item.name)).toContain("Microsoft Edge");
    expect(
      win.some((item) => item.executable.endsWith("Google\\Chrome\\Application\\chrome.exe")),
    ).toBe(true);
    const mac = browserCandidates("darwin", { HOME: "/Users/a" });
    expect(mac[0].executable).toBe("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
    const linux = browserCandidates("linux", { PATH: "/usr/bin:/opt/bin" });
    expect(linux.map((item) => item.executable)).toContain("/opt/bin/chromium");
    expect(new Set(linux.map((item) => item.executable)).size).toBe(linux.length);
  });

  test("finds the first executable candidate or null", async () => {
    const probe = (existing: string[]) => ({
      platform: "darwin" as const,
      env: { HOME: "/h" },
      isExecutable: async (file: string) => existing.includes(file),
    });
    expect(
      (await findBrowser(probe(["/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"])))
        ?.name,
    ).toBe("Microsoft Edge");
    expect(await findBrowser(probe([]))).toBeNull();
  });
});

describe("renderDesign", () => {
  const request = { browser, html: "<h1>Hi</h1>", viewport: { width: 1280, height: 800 } };

  test("renders PNG and PDF through upstream's exporters and cleans its scratch folder", async () => {
    const { core, launches, exported } = fakeCore();
    const png = await renderDesign({ ...request, format: "png", workDirectory: directory, core });
    expect(png).toEqual(PNG);
    const pdf = await renderDesign({ ...request, format: "pdf", workDirectory: directory, core });
    expect(new TextDecoder().decode(pdf.subarray(0, 4))).toBe("%PDF");
    expect(exported[0].options).toMatchObject({
      chromePath: "/fake/chrome",
      injectTailwind: false,
      viewport: { width: 1280, height: 800 },
    });
    expect(launches).toHaveLength(2);
    expect(await readdir(directory)).toEqual([]);
  });

  test("isolates every launch and drops unsafe browser arguments", async () => {
    const { core, launches } = fakeCore();
    await renderDesign({ ...request, format: "png", workDirectory: directory, core });
    expect(launches[0].args).toEqual(expect.arrayContaining([...ISOLATION_ARGS]));
    expect(launches[0].args!.join(" ")).not.toMatch(
      /remote-debugging|no-sandbox|disable-web-security/u,
    );
    expect(launches[0]).toMatchObject({ pipe: true, headless: true });
  });

  test("writes the design's files into the page it renders", async () => {
    const { core, exported } = fakeCore();
    await renderDesign({
      ...request,
      format: "png",
      html: '<img src="img/a.png">',
      files: new Map([["img/a.png", new Uint8Array([1, 2, 3])]]),
      workDirectory: directory,
      core,
    });
    expect(exported[0].source).toBe('<img src="data:image/png;base64,AQID">');
  });

  test("renders the file a stub page points at", async () => {
    const { core, exported } = fakeCore();
    await renderDesign({
      ...request,
      format: "png",
      html: "<!-- artifact source lives in App.jsx -->",
      files: new Map([["App.jsx", new TextEncoder().encode("function App() {}")]]),
      workDirectory: directory,
      core,
    });
    expect(exported[0].source).toBe("function App() {}");
  });

  test("fails with distinct codes for no output, bad output, oversize, timeout and launch errors", async () => {
    const base = { ...request, format: "png" as const, workDirectory: directory };
    const run = (options: FakeOptions, extra: { maxBytes?: number; timeoutMs?: number } = {}) =>
      renderDesign({ ...base, ...extra, core: fakeCore(options).core });
    await expect(run({ write: null })).rejects.toThrow(/LYRE_DESIGN_EXPORT_FAILED/u);
    await expect(run({ write: new Uint8Array([1, 2, 3, 4, 5]) })).rejects.toThrow(
      /LYRE_DESIGN_EXPORT_FAILED.*not a valid PNG/u,
    );
    await expect(run({}, { maxBytes: 4 })).rejects.toThrow(/LYRE_DESIGN_EXPORT_TOO_LARGE/u);
    await expect(run({ hang: true }, { timeoutMs: 20 })).rejects.toThrow(
      /LYRE_DESIGN_EXPORT_TIMEOUT/u,
    );
    await expect(run({ fail: true })).rejects.toThrow(/LYRE_DESIGN_EXPORT_BROWSER_FAILED/u);
    await expect(
      renderDesign({ ...base, html: "x".repeat(2 * 1024 * 1024 + 1), core: fakeCore().core }),
    ).rejects.toThrow(/LYRE_DESIGN_DOCUMENT_TOO_LARGE/u);
    expect(await readdir(directory)).toEqual([]);
  });

  test("pictures each slide found in the page, or else the first screen", async () => {
    const box = { x: 0, y: 0, width: 640, height: 360 };
    const slides = { browser, documents: ["<p>a</p>"], viewport: box, maxBytes: 1_000 };
    await expect(
      renderSlideImages({ ...slides, findSlides: true, core: fakeCore({ boxes: [box, box] }).core }),
    ).resolves.toHaveLength(2);
    await expect(renderSlideImages({ ...slides, core: fakeCore().core })).resolves.toHaveLength(1);
    await expect(
      renderSlideImages({ ...slides, maxBytes: 4, core: fakeCore().core }),
    ).rejects.toThrow(/LYRE_DESIGN_EXPORT_TOO_LARGE/u);
  });
});

describe("export service", () => {
  const scope = { projectId: "p", workspaceId: "w" };
  const context = {} as PluginHandlerContext;
  const service = {
    read: async (_scope: unknown, _context: unknown, artifactId: string) => {
      if (artifactId !== "landing") throw new Error("LYRE_DESIGN_ARTIFACT_NOT_FOUND: nope");
      return {
        artifact: {
          id: "landing",
          title: "Landing Page!",
          kind: "page" as const,
          revision: 1,
          bytes: 10,
          createdAt: 0,
          updatedAt: 0,
        },
        html: "<h1>Hi</h1>",
      };
    },
  };

  test("reports capabilities and renders into dataDirectory/exports", async () => {
    const exportService = createExportService({
      dataDirectory: directory,
      service,
      findBrowser: async () => browser,
      core: () => fakeCore().core,
      now: () => Date.UTC(2026, 10, 2, 12, 0, 0),
    });
    expect(await exportService.capabilities()).toMatchObject({
      render: true,
      browser: "Fake Chrome",
      formats: ["png", "pdf", "pptx"],
    });
    const result = await exportService.render(scope, context, {
      artifactId: "landing",
      format: "png",
    });
    expect(result).toMatchObject({
      format: "png",
      fileName: "landing-page.png",
      mediaType: "image/png",
      bytes: PNG.length,
    });
    expect(decodeBase64(result.base64)).toEqual(PNG);
    expect(result.path.startsWith(path.join(directory, "exports"))).toBe(true);
    expect(result.path).toMatch(/landing-page-20261102120000-[0-9a-f]{8}\.png$/u);
    expect(new Uint8Array(await readFile(result.path))).toEqual(PNG);
    // The output also fits the published schema.
    expect(exportDesign.output.safeParse(result).success).toBe(true);
    expect(getExportCapabilities.output.safeParse(await exportService.capabilities()).success).toBe(
      true,
    );
  });

  test("builds a PowerPoint with one picture per deck slide", async () => {
    const deckService = {
      read: async () => ({
        artifact: {
          id: "deck",
          title: "Pitch Deck",
          kind: "deck" as const,
          revision: 1,
          bytes: 10,
          createdAt: 0,
          updatedAt: 0,
        },
        html: '<body><section class="slide"><h1>One</h1></section><section class="slide"><h1>Two</h1></section></body>',
      }),
    };
    const { core, pages, launches } = fakeCore();
    const exportService = createExportService({
      dataDirectory: directory,
      service: deckService,
      findBrowser: async () => browser,
      core: () => core,
      now: () => Date.UTC(2026, 10, 2, 12, 0, 0),
    });
    const result = await exportService.renderPptx(scope, context, { artifactId: "deck" });
    expect(result).toMatchObject({ fileName: "pitch-deck.pptx", slides: 2 });
    expect(pages).toHaveLength(2);
    expect(launches).toHaveLength(1);
    const bytes = decodeBase64(result.base64)!;
    const archive = new TextDecoder().decode(bytes);
    expect(archive).toContain("ppt/slides/slide2.xml");
    expect(archive).not.toContain("ppt/slides/slide3.xml");
    expect(result.path).toMatch(/pitch-deck-20261102120000-[0-9a-f]{8}\.pptx$/u);
    expect(exportDesignPptx.output.safeParse(result).success).toBe(true);
  });

  test("says so plainly when no browser is installed and still reports capabilities", async () => {
    const exportService = createExportService({
      dataDirectory: directory,
      service,
      findBrowser: async () => null,
    });
    expect(await exportService.capabilities()).toEqual({
      render: false,
      browser: null,
      formats: [],
      maxBytes: 16 * 1024 * 1024,
    });
    await expect(
      exportService.render(scope, context, { artifactId: "landing", format: "pdf" }),
    ).rejects.toThrow(/LYRE_DESIGN_EXPORT_NO_BROWSER/u);
  });

  test("propagates a missing artifact before launching anything", async () => {
    const { core, launches } = fakeCore();
    const exportService = createExportService({
      dataDirectory: directory,
      service,
      findBrowser: async () => browser,
      core: () => core,
    });
    await expect(
      exportService.render(scope, context, { artifactId: "missing", format: "png" }),
    ).rejects.toThrow(/LYRE_DESIGN_ARTIFACT_NOT_FOUND/u);
    expect(launches).toEqual([]);
  });

  const files = async () =>
    new Map<string, Uint8Array>([
      ["img/a.png", new Uint8Array([1, 2, 3])],
      ["styles.css", new TextEncoder().encode("h1{color:red}")],
    ]);

  test("builds one HTML file with the design's files inside, from the source on screen", async () => {
    const exportService = createExportService({
      dataDirectory: directory,
      service,
      findBrowser: async () => null,
      core: () => fakeCore().core,
      readFiles: files,
    });
    const result = await exportService.document(scope, context, {
      artifactId: "landing",
      format: "html",
      source: '<link rel="stylesheet" href="styles.css"><img src="img/a.png">',
    });
    expect(result).toMatchObject({ fileName: "landing-page.html", files: 1 });
    expect(new TextDecoder().decode(decodeBase64(result.base64)!)).toBe(
      '<!doctype html><style>h1{color:red}</style><img src="data:image/png;base64,AQID">',
    );
    expect(exportDesignDocument.output.safeParse(result).success).toBe(true);
  });

  test("builds a ZIP with the design's files and the workspace DESIGN.md", async () => {
    const exportService = createExportService({
      dataDirectory: directory,
      service,
      findBrowser: async () => null,
      core: () => fakeCore().core,
      readFiles: files,
      readDesignMd: async () => "# Brand",
    });
    const result = await exportService.document(scope, context, {
      artifactId: "landing",
      format: "zip",
    });
    const archive = new TextDecoder().decode(decodeBase64(result.base64)!);
    for (const name of ["index.html", "img/a.png", "styles.css", "DESIGN.md", "manifest.json"]) {
      expect(archive).toContain(name);
    }
    expect(archive).toContain("source/index.html");
    expect(result).toMatchObject({ fileName: "landing-page.zip", files: 7 });
    expect(exportDesignDocument.output.safeParse(result).success).toBe(true);
  });

  test("keeps every format as a file for agents and returns its path, not its bytes", async () => {
    const exportService = createExportService({
      dataDirectory: directory,
      service,
      findBrowser: async () => browser,
      core: () => fakeCore().core,
      readFiles: files,
      now: () => Date.UTC(2026, 10, 2, 12, 0, 0),
    });
    const extensions = { html: "html", zip: "zip", pdf: "pdf", png: "png", pptx: "pptx", markdown: "md" };
    for (const format of EXPORT_FILE_FORMATS) {
      const result = await exportService.file(scope, context, { artifactId: "landing", format });
      const extension = extensions[format];
      expect(result.fileName).toBe(`landing-page.${extension}`);
      expect(path.dirname(result.path)).toBe(path.join(directory, "exports"));
      expect(path.basename(result.path)).toMatch(
        new RegExp(`^landing-page-20261102120000-[0-9a-f]{8}\\.${extension}$`, "u"),
      );
      expect((await readFile(result.path)).length).toBe(result.bytes);
      expect(exportDesignFile.output.safeParse(result).success).toBe(true);
    }
  });

  test("an agent export checks the design belongs to the workspace and needs a browser to render", async () => {
    const exportService = createExportService({
      dataDirectory: directory,
      service,
      findBrowser: async () => null,
      core: () => fakeCore().core,
    });
    for (const format of ["html", "zip", "markdown"] as const) {
      await expect(
        exportService.file(scope, context, { artifactId: "missing", format }),
      ).rejects.toThrow(/LYRE_DESIGN_ARTIFACT_NOT_FOUND/u);
    }
    await expect(
      exportService.file(scope, context, { artifactId: "landing", format: "png" }),
    ).rejects.toThrow(/LYRE_DESIGN_EXPORT_NO_BROWSER/u);
  });

  test("prunes old and surplus exports but keeps non-export files", async () => {
    const folder = path.join(directory, "exports");
    await mkdir(folder, { recursive: true });
    const now = Date.now();
    for (let index = 0; index < 23; index += 1) {
      const file = path.join(folder, `f${String(index).padStart(2, "0")}.png`);
      await writeFile(file, "x");
      await utimes(file, new Date(now - index * 1000), new Date(now - index * 1000));
    }
    const old = path.join(folder, "old.pdf");
    await writeFile(old, "x");
    await utimes(old, new Date(now - 3 * 24 * 3600 * 1000), new Date(now - 3 * 24 * 3600 * 1000));
    await writeFile(path.join(folder, "notes.txt"), "keep");
    await pruneExports(folder, now);
    const left = (await readdir(folder)).sort();
    expect(left).toHaveLength(21);
    expect(left).toContain("notes.txt");
    expect(left).not.toContain("old.pdf");
    expect(left).not.toContain("f22.png");
    expect((await stat(path.join(folder, "f00.png"))).isFile()).toBe(true);
  });
});

// Real browser smoke test. Off by default; run it on a machine with Chrome or Edge, after
// tools/codesign-ui/build.mjs:
//   LYRE_DESIGN_BROWSER_TESTS=1 npx vitest run server/export/export.test.ts
describe.runIf(process.env.LYRE_DESIGN_BROWSER_TESTS === "1")("real browser", () => {
  test("runs the design's script, captures the whole page and reaches no network", async () => {
    const found = await findBrowser();
    expect(found).not.toBeNull();
    let requests = 0;
    const server = createServer((_request, response) => {
      requests += 1;
      response.end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const html = `<!doctype html><html><body style="margin:0"><img src="http://127.0.0.1:${port}/x.png"><script>document.body.style.height="2000px"</script></body></html>`;
      const request = {
        browser: found!,
        html,
        viewport: { width: 640, height: 360 },
        workDirectory: directory,
      };
      const png = await renderDesign({ ...request, format: "png" });
      // The height in the PNG header: the script's 2000px page at twice the scale.
      expect(Buffer.from(png).readUInt32BE(20)).toBeGreaterThanOrEqual(4000);
      const pdf = await renderDesign({ ...request, format: "pdf" });
      expect(new TextDecoder().decode(pdf.subarray(0, 4))).toBe("%PDF");
      expect(requests).toBe(0);
    } finally {
      server.close();
    }
  }, 60_000);
});
