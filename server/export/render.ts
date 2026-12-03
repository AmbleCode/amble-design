import { spawn, type ChildProcess, type SpawnOptions } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { EXPORT_MAX_BYTES } from "../../shared/actions/stream-d";
import { DESIGN_MAX_DOCUMENT_BYTES } from "../../shared/design";
import type { BrowserInfo } from "./browser";

/**
 * Server-side PNG and PDF rendering with a locally installed Chromium-family browser, started as a
 * short-lived headless process with its own throwaway profile. No dependency, no DevTools socket,
 * no download. See the "Server exports" section of README.md for what this does and does not do.
 */

export type RenderFormat = "png" | "pdf";

export interface RenderViewport {
  width: number;
  height: number;
}

export type SpawnFn = (
  command: string,
  args: readonly string[],
  options: SpawnOptions,
) => ChildProcess;

export const RENDER_TIMEOUT_MS = 22_000;
const VIRTUAL_TIME_BUDGET_MS = 5_000;
const KEEP_FILES = 20;
const KEEP_MS = 48 * 60 * 60 * 1000;

/**
 * Scripts never run in a server export: the design is rendered from a copy whose first element is
 * a Content-Security-Policy that blocks script, frames, plugins and `file:` loads. Remote images,
 * styles and fonts over http(s) still load, as they do in the preview.
 */
const POLICY = [
  "default-src 'none'",
  "script-src 'none'",
  "style-src 'unsafe-inline' https: http:",
  "img-src data: https: http:",
  "font-src data: https: http:",
  "media-src 'none'",
  "connect-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

export function hardenForExport(html: string): string {
  const body = html
    .replace(/^﻿/u, "")
    .replace(/^\s*<!doctype[^>]*>/iu, "")
    // A refresh could navigate the renderer to a local file, which the policy cannot stop.
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/giu, "");
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${POLICY}">${body}`;
}

export class ExportError extends Error {
  constructor(
    readonly code: string,
    detail: string,
  ) {
    super(`${code}: ${detail}`);
  }
}

export function renderArguments(input: {
  format: RenderFormat;
  profile: string;
  output: string;
  url: string;
  viewport: RenderViewport;
}): string[] {
  const common = [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-sync",
    // macOS: keep the throwaway profile away from the login keychain.
    "--use-mock-keychain",
    "--mute-audio",
    "--hide-scrollbars",
    `--user-data-dir=${input.profile}`,
    `--virtual-time-budget=${VIRTUAL_TIME_BUDGET_MS}`,
  ];
  const specific =
    input.format === "png"
      ? [
          `--window-size=${input.viewport.width},${input.viewport.height}`,
          "--default-background-color=FFFFFFFF",
          `--screenshot=${input.output}`,
        ]
      : ["--no-pdf-header-footer", `--print-to-pdf=${input.output}`];
  return [...common, ...specific, input.url];
}

function terminate(child: ChildProcess): void {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true,
    }).on("error", () => {});
  }
  child.kill("SIGKILL");
}

function magicOk(format: RenderFormat, bytes: Uint8Array): boolean {
  if (format === "png")
    return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
}

export interface RenderOptions {
  browser: BrowserInfo;
  format: RenderFormat;
  html: string;
  viewport: RenderViewport;
  /** Scratch directory. A job folder is created inside it and removed afterwards. */
  workDirectory: string;
  timeoutMs?: number;
  maxBytes?: number;
  spawnProcess?: SpawnFn;
}

/** Render one design to bytes. Cleans up its scratch files whether or not it succeeds. */
export async function renderDesign(options: RenderOptions): Promise<Uint8Array> {
  const { browser, format, viewport } = options;
  const maxBytes = options.maxBytes ?? EXPORT_MAX_BYTES;
  const run = options.spawnProcess ?? (spawn as SpawnFn);
  if (new TextEncoder().encode(options.html).length > DESIGN_MAX_DOCUMENT_BYTES) {
    throw new ExportError("LYRE_DESIGN_DOCUMENT_TOO_LARGE", "This design is too large to render.");
  }
  await mkdir(options.workDirectory, { recursive: true });
  const job = await mkdtemp(path.join(options.workDirectory, "job-"));
  try {
    const source = path.join(job, "design.html");
    const output = path.join(job, format === "png" ? "design.png" : "design.pdf");
    await writeFile(source, hardenForExport(options.html), "utf8");
    const args = renderArguments({
      format,
      profile: path.join(job, "profile"),
      output,
      url: pathToFileURL(source).href,
      viewport,
    });
    const diagnostics = await new Promise<string>((resolve, reject) => {
      let log = "";
      let timedOut = false;
      const child = run(browser.executable, args, {
        stdio: ["ignore", "ignore", "pipe"],
        windowsHide: true,
      });
      const timer = setTimeout(() => {
        timedOut = true;
        terminate(child);
      }, options.timeoutMs ?? RENDER_TIMEOUT_MS);
      child.stderr?.on("data", (chunk: Buffer | string) => {
        if (log.length < 8_192) log += String(chunk);
      });
      child.on("error", (error) => {
        clearTimeout(timer);
        reject(
          new ExportError(
            "LYRE_DESIGN_EXPORT_BROWSER_FAILED",
            `${browser.name} could not be started: ${error.message}`,
          ),
        );
      });
      child.on("close", () => {
        clearTimeout(timer);
        if (timedOut) {
          reject(
            new ExportError(
              "LYRE_DESIGN_EXPORT_TIMEOUT",
              `${browser.name} did not finish within ${Math.round((options.timeoutMs ?? RENDER_TIMEOUT_MS) / 1000)} seconds.`,
            ),
          );
        } else resolve(log);
      });
    });
    // The browser exits 0 even when the page failed to load, so the output file is the proof.
    const info = await stat(output).catch(() => null);
    if (!info || !info.isFile() || info.size === 0) {
      const reason =
        diagnostics
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .at(-1) ?? "no output";
      throw new ExportError(
        "LYRE_DESIGN_EXPORT_FAILED",
        `${browser.name} did not produce a ${format.toUpperCase()} (${reason.slice(0, 200)}).`,
      );
    }
    if (info.size > maxBytes) {
      throw new ExportError(
        "LYRE_DESIGN_EXPORT_TOO_LARGE",
        `The ${format.toUpperCase()} is ${Math.ceil(info.size / 1024 / 1024)} MiB; the limit is ${Math.floor(maxBytes / 1024 / 1024)} MiB. Try a smaller viewport.`,
      );
    }
    const bytes = new Uint8Array(await readFile(output));
    if (!magicOk(format, bytes)) {
      throw new ExportError(
        "LYRE_DESIGN_EXPORT_FAILED",
        `${browser.name} wrote a file that is not a valid ${format.toUpperCase()}.`,
      );
    }
    return bytes;
  } finally {
    await rm(job, { recursive: true, force: true }).catch(() => {});
  }
}

/** Keep at most the 20 newest exports and none older than two days. */
export async function pruneExports(directory: string, now = Date.now()): Promise<void> {
  const names = await readdir(directory).catch(() => [] as string[]);
  const files = await Promise.all(
    names
      .filter((name) => /\.(png|pdf|pptx)$/iu.test(name))
      .map(async (name) => ({
        name,
        modified: (await stat(path.join(directory, name)).catch(() => null))?.mtimeMs ?? 0,
      })),
  );
  files.sort((a, b) => b.modified - a.modified);
  await Promise.all(
    files
      .filter((file, index) => index >= KEEP_FILES || now - file.modified > KEEP_MS)
      .map((file) => unlink(path.join(directory, file.name)).catch(() => {})),
  );
}
