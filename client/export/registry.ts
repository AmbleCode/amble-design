import type { DesignArtifact } from "../../shared/design";
import {
  exportCapabilitiesFor,
  NO_EXPORT_CAPABILITIES,
  type BuiltDocument,
  type ExportCapabilities,
  type RenderedExport,
  type RenderedPptx,
} from "./capabilities";
import { htmlExportFormat } from "./formats/html";
import type { Delivery } from "../chat/handoff";
import { ambleExportFormat } from "./formats/amble";
import { streamDExportFormats } from "./slots/stream-d";

/** The file a format saved, with anything the person should know about it. */
export interface ExportOutcome {
  fileName: string;
  warnings?: string[];
}

/** What an export format receives when the person picks it from the Export menu. */
export interface ExportContext {
  artifact: DesignArtifact;
  /** The project and workspace the artifact is stored under; the agent tools need both. */
  scope: { projectId: string; workspaceId: string };
  /** The source the preview shows, including unsaved edits. */
  html: string;
  platform: "ios" | "android" | "web";
  /** Show a short message in the studio's notice line. */
  notify(message: string): void;
  /** Put a request in the workspace chat box. Absent where there is no chat to reach. */
  send?(request: string): Promise<Delivery>;
  /**
   * Render the saved design to PNG or PDF on the computer that runs Amble. Undefined when that
   * computer has no Chromium-family browser. It renders the saved revision, not unsaved edits.
   */
  renderOnServer?(format: "png" | "pdf"): Promise<RenderedExport>;
  /** One picture per slide as a .pptx, from the saved revision. Undefined on older hosts. */
  renderPptxOnServer?(): Promise<RenderedPptx>;
  /**
   * Build an HTML or ZIP file on the computer that runs Amble from `html`, with the design's own
   * files. Undefined until the host answered; the formats then save the source as it is.
   */
  buildDocument?(format: "html" | "zip"): Promise<BuiltDocument>;
  /** The browser that renders server formats, for messages. */
  renderBrowser?: string | null;
}

export interface ExportAvailabilityContext {
  platform: ExportContext["platform"];
  /** What the host can render. Absent means nothing server-side. */
  capabilities?: ExportCapabilities;
}

export interface ExportFormat {
  /** Stable id, one of: html, markdown, zip, pdf, png, pptx, or a new lowercase word. */
  id: string;
  /** Functions, not strings, so a locale change after import still shows the right text. */
  label(): string;
  /** Second line in the menu. Receives the render browser's name for server formats. */
  hint?(context?: { browser: string | null }): string;
  /** Lower sorts first. The built-in HTML download is 10. */
  order: number;
  /** False hides the entry, for example when the platform cannot save files. */
  available(context: ExportAvailabilityContext): boolean;
  /** Returns what was saved, if a file was. */
  run(context: ExportContext): void | ExportOutcome | Promise<void | ExportOutcome>;
}

/**
 * Every export format, in menu order. Add a format by exporting it from a file under
 * client/export/formats/ and listing it in client/export/slots/stream-d.ts; this file does not
 * change. Reserved ids and intended owners:
 *
 *   html      built in (this stream)
 *   lyre      asks an agent in chat to build the design into the project; needs no DOM
 *   markdown  stream D: client-side HTML to Markdown
 *   zip       stream D: client-side archive of the HTML and extracted assets
 *   pdf       stream D: the browser print dialog (a person saves the PDF there)
 *   pdf-file  stream D: PDF rendered by a local browser; only when the host has one
 *   png       stream D: PNG rendered by a local browser; only when the host has one
 *   pptx      slides as pictures, rendered by a local browser; only when the host has one
 */
export const EXPORT_FORMATS: readonly ExportFormat[] = [
  htmlExportFormat,
  ambleExportFormat,
  ...streamDExportFormats,
]
  .slice()
  .sort((left, right) => left.order - right.order);

export function availableExportFormats(
  platform: ExportContext["platform"],
  capabilities: ExportCapabilities = NO_EXPORT_CAPABILITIES,
): ExportFormat[] {
  return EXPORT_FORMATS.filter((format) => format.available({ platform, capabilities }));
}

export { exportCapabilitiesFor };
