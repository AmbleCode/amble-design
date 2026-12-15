import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import {
  DOCUMENT_EXPORT_MAX_BYTES,
  EXPORT_MAX_BYTES,
  PPTX_EXPORT_MAX_BYTES,
} from "../../shared/actions/stream-d";
import { encodeBase64 } from "../../shared/bytes";
import { deckSlideDocument, parseDeck, DECK_DEFAULT_CANVAS } from "../../shared/deck";
import { buildDesignArchive } from "../../shared/export-assets";
import { createPptx } from "../../shared/pptx";
import { loadChecksCore, type ChecksCore } from "../checks/core";
import type { DesignService } from "../design-service";
import { findBrowser, type BrowserInfo } from "./browser";
import {
  archiveDocument,
  isHtmlSource,
  resolveSource,
  selfContainedDocument,
  type DesignFiles,
} from "./documents";
import { renderEditablePptx } from "./pptx-native";
import {
  assertRenderable,
  ExportError,
  pruneExports,
  renderDesign,
  renderSlideImages,
  type RenderFormat,
  type RenderViewport,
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

export interface DocumentResult {
  fileName: string;
  mediaType: string;
  bytes: number;
  files: number;
  base64: string;
}

export interface ExportService {
  /** The design as one HTML file or a ZIP. `source` is what is on screen, if not the saved page. */
  document(
    scope: { projectId: string; workspaceId: string },
    context: PluginHandlerContext,
    input: { artifactId: string; format: "html" | "zip"; source?: string },
  ): Promise<DocumentResult>;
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
 * Exports on the computer that runs the plugin. Reads the stored design through the design
 * service (so the workspace scope check applies), renders one design at a time, keeps rendered
 * files under `<dataDirectory>/exports` and returns the bytes. It never writes into project files.
 */
export function createExportService(options: {
  dataDirectory: string;
  service: Pick<DesignService, "read">;
  findBrowser?: () => Promise<BrowserInfo | null>;
  /** The bundled upstream logic; tests substitute a fake. */
  core?: () => ChecksCore;
  now?: () => number;
  /** The design's supporting files, which every export carries. */
  readFiles?: (
    scope: { projectId: string; workspaceId: string },
    context: PluginHandlerContext,
    artifactId: string,
  ) => Promise<Map<string, Uint8Array>>;
  /** The workspace's DESIGN.md, for an archive of a design that has none of its own. */
  readDesignMd?: (
    scope: { projectId: string; workspaceId: string },
    context: PluginHandlerContext,
  ) => Promise<string | null>;
  renderEditable?: typeof renderEditablePptx;
}): ExportService {
  const locate = options.findBrowser ?? (() => findBrowser());
  const now = options.now ?? (() => Date.now());
  const loadCore = options.core ?? loadChecksCore;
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

  async function designFiles(
    scope: { projectId: string; workspaceId: string },
    context: PluginHandlerContext,
    artifactId: string,
  ): Promise<DesignFiles> {
    return (await options.readFiles?.(scope, context, artifactId)) ?? new Map();
  }

  return {
    async document(scope, context, input) {
      // Reading through the service re-checks the workspace and project.
      const stored = await options.service.read(scope, context, input.artifactId);
      const html = input.source ?? stored.html;
      assertRenderable(html);
      const files = await designFiles(scope, context, input.artifactId);
      const core = loadCore();
      const { source, path: sourcePath } = resolveSource(core, html, files);
      const title = stored.artifact.title;
      let bytes: Uint8Array;
      let count = 1;
      if (input.format === "html") {
        bytes = new TextEncoder().encode(selfContainedDocument(core, source, files));
      } else {
        const designMd = await options.readDesignMd?.(scope, context);
        const archive = buildDesignArchive({
          title,
          html: source,
          document: archiveDocument(core, source),
          files,
          sourcePath,
          now: new Date(now()),
          ...(designMd ? { designMd } : {}),
        });
        bytes = archive.bytes;
        count = archive.files.length;
      }
      if (bytes.length > DOCUMENT_EXPORT_MAX_BYTES) {
        throw new ExportError("LYRE_DESIGN_EXPORT_TOO_LARGE", "The export is too large to return.");
      }
      return {
        fileName: `${slug(title)}.${input.format}`,
        mediaType: input.format === "html" ? "text/html;charset=utf-8" : "application/zip",
        bytes: bytes.length,
        files: count,
        base64: encodeBase64(bytes),
      };
    },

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
      const files = await designFiles(scope, context, input.artifactId);
      return enqueue(async () => {
        assertRenderable(document.html);
        const core = loadCore();
        const { source } = resolveSource(core, document.html, files);
        // Slides can be read from the text of a page; a JSX source only shows them once it runs.
        const html = isHtmlSource(source);
        const deck = html ? parseDeck(source) : null;
        const slides = deck?.slides ?? [];
        const size = deck && slides.length > 0 ? deck.canvas : DECK_DEFAULT_CANVAS;
        const pages =
          deck && slides.length > 0
            ? slides.map((slide) => deckSlideDocument(source, deck, slide.index, "isolate"))
            : [source];
        const images = await renderSlideImages({
          browser: found,
          documents: pages.map((page) => selfContainedDocument(core, page, files)),
          viewport: size,
          findSlides: !html && document.artifact.kind === "deck",
          maxBytes: PPTX_EXPORT_MAX_BYTES - 1024 * 1024,
          core,
        });
        const bytes = createPptx(
          images.map((png, index) => ({
            png,
            alt:
              slides.length > 0 || images.length > 1
                ? slides[index]?.title || `Slide ${index + 1}`
                : document.artifact.title,
          })),
          size,
          { title: document.artifact.title, now: new Date(now()) },
        );
        return keepPptx(document.artifact.title, bytes, images.length);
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
      const files = await designFiles(scope, context, input.artifactId);
      return enqueue(async () => {
        const bytes = await renderDesign({
          browser: found,
          format: input.format,
          html: document.html,
          files,
          viewport: input.viewport ?? DEFAULT_VIEWPORT,
          workDirectory: path.join(exportsDirectory, ".work"),
          core: loadCore(),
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
