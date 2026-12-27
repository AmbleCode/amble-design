/**
 * Editable PowerPoint: text, shapes, tables and charts stay editable, using upstream's native
 * exporter in the same isolated browser as the design checks. Design files are inlined first, so
 * the browser needs nothing from disk or the network.
 */
import { parseDeck } from "../../shared/deck";
import { guardLaunch, withDeadline } from "../checks/browser";
import { loadChecksCore, type ChecksCore } from "../checks/core";
import { mimeType } from "../checks/preview";

const RENDER_TIMEOUT_MS = 25_000;

/** Replaces relative references to the design's own files with data URLs. */
export function inlineDesignFiles(html: string, files: ReadonlyMap<string, Uint8Array>): string {
  if (files.size === 0) return html;
  const data = (reference: string): string | null => {
    const target = reference.split(/[?#]/u)[0]!.replace(/^\.\//u, "");
    const body = files.get(target);
    return body ? `data:${mimeType(target)};base64,${Buffer.from(body).toString("base64")}` : null;
  };
  return html
    .replace(
      /(\b(?:src|href|poster)\s*=\s*)(["'])([^"']*)\2/giu,
      (match, lead: string, quote: string, reference: string) => {
        const url = data(reference);
        return url ? `${lead}${quote}${url}${quote}` : match;
      },
    )
    .replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/giu, (match, _quote: string, reference: string) => {
      const url = data(reference.trim());
      return url ? `url("${url}")` : match;
    });
}

/** The slide elements Amble's deck convention uses, in the form the exporter accepts. */
export function slideSelector(html: string): string | undefined {
  const { source } = parseDeck(html);
  if (source === "class") return ".slide, .deck-slide, .ppt-slide, .slide-frame";
  if (source === "section") return "section";
  if (source === "screen-label") return "[data-screen-label]";
  return undefined;
}

export interface EditablePptx {
  bytes: Uint8Array;
  slides: number;
  warnings: string[];
}

export async function renderEditablePptx(
  input: {
    executable: string;
    html: string;
    title: string;
    files?: ReadonlyMap<string, Uint8Array>;
  },
  core: ChecksCore = loadChecksCore(),
): Promise<EditablePptx> {
  const slot = guardLaunch(core.puppeteer);
  const stop = new AbortController();
  slot.signal = stop.signal;
  try {
    const selector = slideSelector(input.html);
    const models = await withDeadline(
      core.renderNativeSlides(inlineDesignFiles(input.html, input.files ?? new Map()), {
        chromePath: input.executable,
        injectTailwind: false,
        // The upstream exporter only captures a GIF for a MotionStage and falls back to a poster.
        embedMotionAsGif: true,
        renderTimeoutMs: 20_000,
        ...(selector ? { slideSelector: selector } : {}),
      }),
      RENDER_TIMEOUT_MS,
      () => stop.abort(),
    );
    const presentation = new core.PptxGenJS();
    presentation.layout = "LAYOUT_WIDE";
    presentation.title = input.title;
    const warnings = core.addNativeSlides(presentation, models);
    return {
      bytes: await presentation.write({ outputType: "nodebuffer" }),
      slides: models.length,
      warnings: warnings.slice(0, 40).map((warning) => warning.slice(0, 400)),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.startsWith("LYRE_")) throw error;
    throw new Error(`LYRE_DESIGN_EXPORT_FAILED: ${message.slice(0, 500)}`, { cause: error });
  } finally {
    delete slot.signal;
  }
}
