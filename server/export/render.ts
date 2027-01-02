import { mkdir, mkdtemp, readFile, readdir, rm, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { EXPORT_MAX_BYTES } from "../../shared/actions/stream-d";
import { DESIGN_MAX_DOCUMENT_BYTES } from "../../shared/design";
import { inlineExportAssets } from "../../shared/inline-assets";
import { guardLaunch, withBrowser, withDeadline } from "../checks/browser";
import { loadChecksCore, type ChecksCore } from "../checks/core";
import type { BrowserInfo } from "./browser";
import { designAssets, resolveSource, type DesignFiles } from "./documents";

/**
 * Server-side PNG, PDF and slide rendering with a locally installed Chromium-family browser. The
 * design's scripts run, so every launch goes through the design checks' isolation: no network, a
 * throwaway profile, a DevTools pipe rather than a port, the Chrome sandbox on and a deadline that
 * kills the browser. The design's files are written into the page, so nothing is read from disk.
 * See the "Server exports" section of README.md.
 */

export type RenderFormat = "png" | "pdf";

export interface RenderViewport {
  width: number;
  height: number;
}

export const RENDER_TIMEOUT_MS = 22_000;
const PAGE_TIMEOUT_MS = 15_000;
const MAX_SLIDES = 200;
const KEEP_FILES = 20;
const KEEP_MS = 48 * 60 * 60 * 1000;

export class ExportError extends Error {
  constructor(
    readonly code: string,
    detail: string,
  ) {
    super(`${code}: ${detail}`);
  }
}

/** Gives a browser failure its export code. Errors that already carry an Amble code are kept. */
function browserError(browser: BrowserInfo, error: unknown, timeoutMs: number): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (message.startsWith("LYRE_DESIGN_CHECK_TIMEOUT")) {
    return new ExportError(
      "LYRE_DESIGN_EXPORT_TIMEOUT",
      `${browser.name} did not finish within ${Math.round(timeoutMs / 1000)} seconds.`,
    );
  }
  if (error instanceof Error && message.startsWith("LYRE_")) return error;
  if (/failed to launch|ENOENT|EACCES/iu.test(message)) {
    return new ExportError(
      "LYRE_DESIGN_EXPORT_BROWSER_FAILED",
      `${browser.name} could not be started: ${message.slice(0, 200)}`,
    );
  }
  return new ExportError(
    "LYRE_DESIGN_EXPORT_FAILED",
    `${browser.name} could not render the design: ${message.slice(0, 300)}`,
  );
}

function magicOk(format: RenderFormat, bytes: Uint8Array): boolean {
  if (format === "png")
    return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
}

export function assertRenderable(source: string): void {
  if (new TextEncoder().encode(source).length > DESIGN_MAX_DOCUMENT_BYTES) {
    throw new ExportError("LYRE_DESIGN_DOCUMENT_TOO_LARGE", "This design is too large to render.");
  }
}

export interface RenderOptions {
  browser: BrowserInfo;
  format: RenderFormat;
  /** The stored page. Its files are written in here, and a JSX source is wrapped upstream. */
  html: string;
  files?: DesignFiles;
  viewport: RenderViewport;
  /** Scratch directory. A job folder is created inside it and removed afterwards. */
  workDirectory: string;
  timeoutMs?: number;
  maxBytes?: number;
  core?: ChecksCore;
}

/**
 * Render one design to bytes with upstream's exporters: a PNG of the whole page (decks stacked)
 * and a PDF (one page per slide for decks). Cleans up its scratch files either way.
 */
export async function renderDesign(options: RenderOptions): Promise<Uint8Array> {
  const { browser, format, viewport } = options;
  const maxBytes = options.maxBytes ?? EXPORT_MAX_BYTES;
  const timeoutMs = options.timeoutMs ?? RENDER_TIMEOUT_MS;
  assertRenderable(options.html);
  const core = options.core ?? loadChecksCore();
  const files = options.files ?? new Map<string, Uint8Array>();
  const { source } = resolveSource(core, options.html, files);
  // Upstream wraps the source itself, so only the files are written in here.
  const inlined = inlineExportAssets(source, designAssets(files));
  await mkdir(options.workDirectory, { recursive: true });
  const job = await mkdtemp(path.join(options.workDirectory, "job-"));
  try {
    const output = path.join(job, format === "png" ? "design.png" : "design.pdf");
    const slot = guardLaunch(core.puppeteer);
    const stop = new AbortController();
    slot.signal = stop.signal;
    try {
      const render = format === "png" ? core.exportPng : core.exportPdf;
      await withDeadline(
        render(inlined, output, {
          chromePath: browser.executable,
          // The browser has no network, so a CDN script could only fail.
          injectTailwind: false,
          renderTimeoutMs: PAGE_TIMEOUT_MS,
          ...(format === "png" ? { viewport } : {}),
        }),
        timeoutMs,
        () => stop.abort(),
      );
    } catch (error) {
      throw browserError(browser, error, timeoutMs);
    } finally {
      delete slot.signal;
    }
    const info = await stat(output).catch(() => null);
    if (!info || !info.isFile() || info.size === 0) {
      throw new ExportError(
        "LYRE_DESIGN_EXPORT_FAILED",
        `${browser.name} did not produce a ${format.toUpperCase()}.`,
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

/** The visible boxes of a deck's slides, found the way upstream's picture export finds them. */
const SLIDE_BOXES = `(() => {
  let slides = Array.from(document.querySelectorAll('section'));
  if (!slides.length) {
    slides = Array.from(document.querySelectorAll('[data-slide], [data-pptx-slide], [data-slide-container], .slide'));
  }
  return slides
    .map((el) => el.getBoundingClientRect())
    .filter((box) => box.width > 0 && box.height > 0)
    .map((box) => ({ x: Math.max(0, box.x + scrollX), y: Math.max(0, box.y + scrollY), width: box.width, height: box.height }));
})()`;

export interface SlideOptions {
  browser: BrowserInfo;
  /** Complete pages, ready to load. */
  documents: readonly string[];
  viewport: RenderViewport;
  /** Picture each slide element found in the rendered page instead of the first screen. */
  findSlides?: boolean;
  timeoutMs?: number;
  maxBytes: number;
  core?: ChecksCore;
}

/** Pictures for a presentation, all from one isolated browser. */
export async function renderSlideImages(options: SlideOptions): Promise<Uint8Array[]> {
  const { browser, viewport, maxBytes } = options;
  const timeoutMs = options.timeoutMs ?? RENDER_TIMEOUT_MS;
  const core = options.core ?? loadChecksCore();
  let total = 0;
  try {
    return await withBrowser(
      { puppeteer: core.puppeteer, executable: browser.executable, timeoutMs },
      async (instance) => {
        const images: Uint8Array[] = [];
        const keep = (png: Uint8Array) => {
          total += png.length;
          if (total > maxBytes) {
            throw new ExportError(
              "LYRE_DESIGN_EXPORT_TOO_LARGE",
              `The slides add up to more than ${Math.floor(maxBytes / 1024 / 1024)} MiB. Export fewer slides or simplify the design.`,
            );
          }
          images.push(png);
        };
        for (const document of options.documents) {
          const page = await instance.newPage();
          await page.setViewport(viewport);
          await page.setContent(document, { waitUntil: "load", timeout: PAGE_TIMEOUT_MS });
          await page.evaluate("document.fonts?.ready.then(() => true) ?? true");
          const boxes = options.findSlides
            ? await page.evaluate<{ x: number; y: number; width: number; height: number }[]>(
                SLIDE_BOXES,
              )
            : [];
          if (boxes.length === 0) keep(await page.screenshot({ type: "png" }));
          for (const clip of boxes.slice(0, MAX_SLIDES)) {
            keep(await page.screenshot({ type: "png", clip, captureBeyondViewport: true }));
          }
        }
        return images;
      },
    );
  } catch (error) {
    throw browserError(browser, error, timeoutMs);
  }
}

/** Keep at most the 20 newest exports and none older than two days. */
export async function pruneExports(directory: string, now = Date.now()): Promise<void> {
  const names = await readdir(directory).catch(() => [] as string[]);
  const files = await Promise.all(
    names
      .filter((name) => /\.(png|pdf|pptx|html|zip|md)$/iu.test(name))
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
