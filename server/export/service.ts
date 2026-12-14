import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { EXPORT_MAX_BYTES, PPTX_EXPORT_MAX_BYTES } from "../../shared/actions/stream-d";
import { encodeBase64 } from "../../shared/bytes";
import { deckSlideDocument, parseDeck, DECK_DEFAULT_CANVAS } from "../../shared/deck";
import { createPptx } from "../../shared/pptx";
import type { DesignService } from "../design-service";
import { findBrowser, type BrowserInfo } from "./browser";
import { renderEditablePptx } from "./pptx-native";
import {
  ExportError,
  pruneExports,
  renderDesign,
  type RenderFormat,
  type RenderViewport,
  type SpawnFn,
} from "./render";

export interface ExportCapabilities {
  render: boolean;
  browser: string | null;
  formats: (RenderFormat | "pptx")[];
  maxBytes: number;
}

export interface ExportResult {
  format: RenderFormat;
  fileName: string;
  mediaType: string;
  bytes: number;
  path: string;
  base64: string;
}

export interface PptxResult {
  fileName: string;
  mediaType: string;
  bytes: number;
  slides: number;
  path: string;
  base64: string;
  warnings?: string[];
}

export interface ExportService {
  renderPptx(
    scope: { projectId: string; workspaceId: string },
    context: PluginHandlerContext,
    input: { artifactId: string; editable?: boolean },
  ): Promise<PptxResult>;
  capabilities(): Promise<ExportCapabilities>;
  render(
    scope: { projectId: string; workspaceId: string },
    context: PluginHandlerContext,
    input: { artifactId: string; format: RenderFormat; viewport?: RenderViewport },
  ): Promise<ExportResult>;
}

const DEFAULT_VIEWPORT: RenderViewport = { width: 1280, height: 800 };
const BROWSER_CACHE_MS = 60_000;

function slug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, "-")
      .replace(/^-+|-+$/gu, "")
      .slice(0, 48) || "design"
  );
}

/**
 * PNG and PDF export on the computer that runs the plugin. Reads the stored design through the
 * design service (so the workspace scope check applies), renders one design at a time, keeps the
 * file under `<dataDirectory>/exports` and returns the bytes. It never writes into project files.
 */
export function createExportService(options: {
  dataDirectory: string;
  service: Pick<DesignService, "read">;
  findBrowser?: () => Promise<BrowserInfo | null>;
  spawnProcess?: SpawnFn;
  now?: () => number;
  /** The design's supporting files, inlined into an editable presentation. */
  readFiles?: (
    scope: { projectId: string; workspaceId: string },
    context: PluginHandlerContext,
    artifactId: string,
  ) => Promise<Map<string, Uint8Array>>;
  renderEditable?: typeof renderEditablePptx;
}): ExportService {
  const locate = options.findBrowser ?? (() => findBrowser());
  const now = options.now ?? (() => Date.now());
  const exportsDirectory = path.join(options.dataDirectory, "exports");
  let cached: { at: number; browser: BrowserInfo | null } | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  async function browser(): Promise<BrowserInfo | null> {
    if (cached && now() - cached.at < BROWSER_CACHE_MS) return cached.browser;
    const found = await locate();
    cached = { at: now(), browser: found };
    return found;
  }

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const run = queue.then(operation, operation);
    queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async function keepPptx(title: string, bytes: Uint8Array, slides: number) {
    if (bytes.length > PPTX_EXPORT_MAX_BYTES) {
      throw new ExportError(
        "LYRE_DESIGN_EXPORT_TOO_LARGE",
        "The presentation is too large to return.",
      );
    }
    const stamp = new Date(now())
      .toISOString()
      .replace(/[-:T.Z]/gu, "")
      .slice(0, 14);
    const base = slug(title);
    const stored = path.join(exportsDirectory, `${base}-${stamp}-${randomUUID().slice(0, 8)}.pptx`);
    await mkdir(exportsDirectory, { recursive: true });
    await writeFile(stored, bytes);
    await pruneExports(exportsDirectory, now());
    return {
      fileName: `${base}.pptx`,
      mediaType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      bytes: bytes.length,
      slides,
      path: stored,
      base64: encodeBase64(bytes),
    };
  }

  return {
    async capabilities() {
      const found = await browser();
      return {
        render: found !== null,
        browser: found?.name ?? null,
        formats: found ? ["png", "pdf", "pptx"] : [],
        maxBytes: EXPORT_MAX_BYTES,
      };
    },

    async renderPptx(scope, context, input) {
      const found = await browser();
      if (!found) {
        throw new ExportError(
          "LYRE_DESIGN_EXPORT_NO_BROWSER",
          "PowerPoint files need Google Chrome, Microsoft Edge, Chromium or Brave on the computer that runs Amble. Install one, or set LYRE_DESIGN_BROWSER to its executable.",
        );
      }
      const document = await options.service.read(scope, context, input.artifactId);
      if (input.editable) {
        const files = await options.readFiles?.(scope, context, input.artifactId);
        return enqueue(async () => {
          const result = await (options.renderEditable ?? renderEditablePptx)({
            executable: found.executable,
            html: document.html,
            title: document.artifact.title,
            ...(files ? { files } : {}),
          });
          return {
            ...(await keepPptx(document.artifact.title, result.bytes, result.slides)),
            warnings: result.warnings,
          };
        });
      }
      return enqueue(async () => {
        const deck = parseDeck(document.html);
        const size = deck.slides.length > 0 ? deck.canvas : DECK_DEFAULT_CANVAS;
        const pages =
          deck.slides.length > 0
            ? deck.slides.map((slide) => ({
                html: deckSlideDocument(document.html, deck, slide.index, "isolate"),
                alt: slide.title || `Slide ${slide.index + 1}`,
              }))
            : [{ html: document.html, alt: document.artifact.title }];
        const slides = [];
        let total = 0;
        for (const page of pages) {
          const png = await renderDesign({
            browser: found,
            format: "png",
            html: page.html,
            viewport: size,
            workDirectory: path.join(exportsDirectory, ".work"),
            spawnProcess: options.spawnProcess,
          });
          total += png.length;
          if (total > PPTX_EXPORT_MAX_BYTES - 1024 * 1024) {
            throw new ExportError(
              "LYRE_DESIGN_EXPORT_TOO_LARGE",
              `The slides add up to more than ${Math.floor(PPTX_EXPORT_MAX_BYTES / 1024 / 1024)} MiB. Export fewer slides or simplify the design.`,
            );
          }
          slides.push({ png, alt: page.alt });
        }
        const bytes = createPptx(slides, size, {
          title: document.artifact.title,
          now: new Date(now()),
        });
        return keepPptx(document.artifact.title, bytes, slides.length);
      });
    },

    async render(scope, context, input) {
      const found = await browser();
      if (!found) {
        throw new ExportError(
          "LYRE_DESIGN_EXPORT_NO_BROWSER",
          "PNG and PDF files need Google Chrome, Microsoft Edge, Chromium or Brave on the computer that runs Amble. Install one, or set LYRE_DESIGN_BROWSER to its executable.",
        );
      }
      // Reading through the service re-checks the workspace and project.
      const document = await options.service.read(scope, context, input.artifactId);
      return enqueue(async () => {
        const bytes = await renderDesign({
          browser: found,
          format: input.format,
          html: document.html,
          viewport: input.viewport ?? DEFAULT_VIEWPORT,
          workDirectory: path.join(exportsDirectory, ".work"),
          spawnProcess: options.spawnProcess,
        });
        const stamp = new Date(now())
          .toISOString()
          .replace(/[-:T.Z]/gu, "")
          .slice(0, 14);
        const base = slug(document.artifact.title);
        const stored = path.join(
          exportsDirectory,
          `${base}-${stamp}-${randomUUID().slice(0, 8)}.${input.format}`,
        );
        await mkdir(exportsDirectory, { recursive: true });
        await writeFile(stored, bytes);
        await pruneExports(exportsDirectory, now());
        return {
          format: input.format,
          fileName: `${base}.${input.format}`,
          mediaType: input.format === "png" ? "image/png" : "application/pdf",
          bytes: bytes.length,
          path: stored,
          base64: encodeBase64(bytes),
        };
      });
    },
  };
}
