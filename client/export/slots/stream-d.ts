import { markdownExportFormat } from "../formats/markdown";
import { pdfPrintExportFormat } from "../formats/pdf";
import { pdfFileExportFormat, pngExportFormat } from "../formats/rendered";
import { pptxExportFormat } from "../formats/pptx";
import type { ExportFormat } from "../registry";
import {
  tokensCssExportFormat,
  tokensDtcgExportFormat,
  tokensTailwindExportFormat,
} from "../formats/tokens";
import { zipExportFormat } from "../formats/zip";

/**
 * Stream D owns this file. Put each new format in client/export/formats/<id>.ts and list it here;
 * client/export/registry.ts already imports this array.
 *
 * PPTX is picture-per-slide and needs the host's local browser, like PNG.
 */
export const streamDExportFormats: readonly ExportFormat[] = [
  markdownExportFormat,
  zipExportFormat,
  pdfPrintExportFormat,
  pdfFileExportFormat,
  pngExportFormat,
  pptxExportFormat,
  tokensCssExportFormat,
  tokensTailwindExportFormat,
  tokensDtcgExportFormat,
];
