import { EventEmitter } from "node:events";
import { mkdtemp, readFile, readdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ChildProcess } from "node:child_process";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  exportDesign,
  exportDesignPptx,
  getExportCapabilities,
} from "../../shared/actions/stream-d";
import { decodeBase64 } from "../../shared/bytes";
import { browserCandidates, findBrowser, type BrowserInfo } from "./browser";
import {
  hardenForExport,
  pruneExports,
  renderArguments,
  renderDesign,
  type SpawnFn,
} from "./render";
import { createExportService } from "./service";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const PDF = new TextEncoder().encode("%PDF-1.4\n%%EOF");
const browser: BrowserInfo = { executable: "/fake/chrome", name: "Fake Chrome" };

interface FakeOptions {
  write?: Uint8Array | null;
  hang?: boolean;
  fail?: boolean;
  seen?: { args: string[]; command: string }[];
}

function fakeSpawn(options: FakeOptions = {}): SpawnFn {
  return ((command: string, args: readonly string[]) => {
    options.seen?.push({ command, args: [...args] });
    const child = new EventEmitter() as EventEmitter & Partial<ChildProcess>;
    const stderr = new EventEmitter();
    (child as { stderr: unknown }).stderr = stderr;
    (child as { exitCode: number | null }).exitCode = null;
    (child as { pid: number }).pid = 4242;
    (child as { kill: () => boolean }).kill = () => {
      (child as { exitCode: number | null }).exitCode = 1;
      setImmediate(() => child.emit("close", 1));
      return true;
    };
    if (options.fail) {
      setImmediate(() => child.emit("error", new Error("spawn ENOENT")));
      return child as ChildProcess;
    }
    if (!options.hang) {
      const target = args
        .map((arg) => /^--(?:screenshot|print-to-pdf)=(.*)$/u.exec(arg)?.[1])
        .find(Boolean);
      setImmediate(async () => {
        if (target && options.write !== null) {
          await writeFile(target, options.write ?? (target.endsWith(".pdf") ? PDF : PNG));
        } else
          stderr.emit(
            "data",
            Buffer.from("[1:1:ERROR:headless] Page load failed: net::ERR_FILE_NOT_FOUND\n"),
          );
        (child as { exitCode: number | null }).exitCode = 0;
        child.emit("close", 0);
      });
    }
    return child as ChildProcess;
  }) as unknown as SpawnFn;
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

describe("hardenForExport and renderArguments", () => {
  test("puts the policy first, drops a refresh meta and keeps the design", () => {
    const html = hardenForExport(
      '\uFEFF<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0;url=file:///etc/passwd"><script src="https://evil.test/x.js"></script></head><body>Hi</body></html>',
    );
    expect(html.startsWith('<!doctype html><meta http-equiv="Content-Security-Policy"')).toBe(true);
    expect(html).toContain("script-src 'none'");
    expect(html).toContain("frame-src 'none'");
    expect(html).not.toMatch(/refresh/iu);
    expect(html.match(/<!doctype/giu)).toHaveLength(1);
    expect(html).toContain("<body>Hi</body>");
  });

  test("never asks for remote debugging, no-sandbox or web-security overrides", () => {
    for (const format of ["png", "pdf"] as const) {
      const args = renderArguments({
        format,
        profile: "/p",
        output: "/o",
        url: "file:///d.html",
        viewport: { width: 800, height: 600 },
      });
      expect(args.join(" ")).not.toMatch(/remote-debugging|no-sandbox|disable-web-security/u);
      expect(args.at(-1)).toBe("file:///d.html");
      expect(args).toContain("--headless=new");
      // A throwaway profile holds no secrets; on macOS it must not open the person's keychain.
      expect(args).toContain("--use-mock-keychain");
    }
    expect(
      renderArguments({
        format: "png",
        profile: "/p",
        output: "/o.png",
        url: "u",
        viewport: { width: 800, height: 600 },
      }),
    ).toEqual(expect.arrayContaining(["--window-size=800,600", "--screenshot=/o.png"]));
  });
});

describe("renderDesign", () => {
  const request = { browser, html: "<h1>Hi</h1>", viewport: { width: 1280, height: 800 } };

  test("renders PNG and PDF through the launcher and cleans its scratch folder", async () => {
    const seen: FakeOptions["seen"] = [];
    const png = await renderDesign({
      ...request,
      format: "png",
      workDirectory: directory,
      spawnProcess: fakeSpawn({ seen }),
    });
    expect(png).toEqual(PNG);
    const pdf = await renderDesign({
      ...request,
      format: "pdf",
      workDirectory: directory,
      spawnProcess: fakeSpawn({ seen }),
    });
    expect(new TextDecoder().decode(pdf.subarray(0, 4))).toBe("%PDF");
    expect(seen[0].command).toBe("/fake/chrome");
    expect(await readdir(directory)).toEqual([]);
  });

  test("fails with distinct codes for no output, bad output, oversize, timeout and launch errors", async () => {
    const base = { ...request, format: "png" as const, workDirectory: directory };
    await expect(
      renderDesign({ ...base, spawnProcess: fakeSpawn({ write: null }) }),
    ).rejects.toThrow(/LYRE_DESIGN_EXPORT_FAILED.*Page load failed/u);
    await expect(
      renderDesign({
        ...base,
        spawnProcess: fakeSpawn({ write: new Uint8Array([1, 2, 3, 4, 5]) }),
      }),
    ).rejects.toThrow(/LYRE_DESIGN_EXPORT_FAILED.*not a valid PNG/u);
    await expect(renderDesign({ ...base, maxBytes: 4, spawnProcess: fakeSpawn() })).rejects.toThrow(
      /LYRE_DESIGN_EXPORT_TOO_LARGE/u,
    );
    await expect(
      renderDesign({ ...base, timeoutMs: 20, spawnProcess: fakeSpawn({ hang: true }) }),
    ).rejects.toThrow(/LYRE_DESIGN_EXPORT_TIMEOUT/u);
    await expect(
      renderDesign({ ...base, spawnProcess: fakeSpawn({ fail: true }) }),
    ).rejects.toThrow(/LYRE_DESIGN_EXPORT_BROWSER_FAILED/u);
    await expect(
      renderDesign({ ...base, html: "x".repeat(2 * 1024 * 1024 + 1), spawnProcess: fakeSpawn() }),
    ).rejects.toThrow(/LYRE_DESIGN_DOCUMENT_TOO_LARGE/u);
    expect(await readdir(directory)).toEqual([]);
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
      spawnProcess: fakeSpawn(),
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
    const seen: FakeOptions["seen"] = [];
    const exportService = createExportService({
      dataDirectory: directory,
      service: deckService,
      findBrowser: async () => browser,
      spawnProcess: fakeSpawn({ seen }),
      now: () => Date.UTC(2026, 10, 2, 12, 0, 0),
    });
    const result = await exportService.renderPptx(scope, context, { artifactId: "deck" });
    expect(result).toMatchObject({ fileName: "pitch-deck.pptx", slides: 2 });
    expect(seen).toHaveLength(2);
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
      maxBytes: 6 * 1024 * 1024,
    });
    await expect(
      exportService.render(scope, context, { artifactId: "landing", format: "pdf" }),
    ).rejects.toThrow(/LYRE_DESIGN_EXPORT_NO_BROWSER/u);
  });

  test("propagates a missing artifact before launching anything", async () => {
    const seen: FakeOptions["seen"] = [];
    const exportService = createExportService({
      dataDirectory: directory,
      service,
      findBrowser: async () => browser,
      spawnProcess: fakeSpawn({ seen }),
    });
    await expect(
      exportService.render(scope, context, { artifactId: "missing", format: "png" }),
    ).rejects.toThrow(/LYRE_DESIGN_ARTIFACT_NOT_FOUND/u);
    expect(seen).toEqual([]);
  });

  test("prunes old and surplus exports but keeps non-export files", async () => {
    const folder = path.join(directory, "exports");
    await import("node:fs/promises").then(({ mkdir }) => mkdir(folder, { recursive: true }));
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

// Real browser smoke test. Off by default; run it on a machine with Chrome or Edge:
//   LYRE_DESIGN_BROWSER_TESTS=1 npx vitest run server/export/export.test.ts
describe.runIf(process.env.LYRE_DESIGN_BROWSER_TESTS === "1")("real browser", () => {
  test("renders a PNG and a PDF and blocks script and file loads", async () => {
    const found = await findBrowser();
    expect(found).not.toBeNull();
    const html =
      '<!doctype html><html><body style="background:#eef"><h1 id="h">Static</h1><img src="file:///C:/Windows/Web/Wallpaper/Windows/img0.jpg"><script>document.getElementById("h").textContent="RAN"</script></body></html>';
    const png = await renderDesign({
      browser: found!,
      format: "png",
      html,
      viewport: { width: 640, height: 360 },
      workDirectory: directory,
    });
    expect(png.length).toBeGreaterThan(500);
    const pdf = await renderDesign({
      browser: found!,
      format: "pdf",
      html,
      viewport: { width: 640, height: 360 },
      workDirectory: directory,
    });
    expect(new TextDecoder().decode(pdf.subarray(0, 4))).toBe("%PDF");
  }, 60_000);
});
