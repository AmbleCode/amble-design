import { decodeBase64 } from "../../../shared/bytes";
import { t } from "../../i18n";
import { canExportFiles, downloadBytes, exportBrowser } from "../browser";
import { formatBytes } from "../export-model";
import type { ExportFormat } from "../registry";

function renderedFormat(input: {
  id: "png" | "pdf-file";
  format: "png" | "pdf";
  order: number;
  label(): string;
  hint(browser: string): string;
}): ExportFormat {
  return {
    id: input.id,
    label: input.label,
    hint: (context) => input.hint(context?.browser ?? ""),
    order: input.order,
    // Hidden until the host reported a local browser, and on clients that cannot save a file.
    available: ({ platform, capabilities }) =>
      platform === "web" && canExportFiles() && Boolean(capabilities?.render),
    async run({ renderOnServer, renderBrowser, notify }) {
      const browser = exportBrowser();
      if (!browser) return;
      if (!renderOnServer) throw new Error(t("export.error.noRenderer"));
      notify(t("export.rendering", { browser: renderBrowser ?? "" }));
      const result = await renderOnServer(input.format);
      const bytes = decodeBase64(result.base64);
      if (!bytes) throw new Error(t("export.error.badFile"));
      downloadBytes(browser, bytes, result.mediaType, result.fileName);
      notify(t("export.done.rendered", { name: result.fileName, size: formatBytes(result.bytes) }));
      return { fileName: result.fileName };
    },
  };
}

/** PNG of the whole page at the stage's device width, rendered by Chrome or Edge on the host. */
export const pngExportFormat = renderedFormat({
  id: "png",
  format: "png",
  order: 50,
  label: () => t("export.png"),
  hint: (browser) => t("export.png.hint", { browser }),
});

/** A real PDF file from the same renderer. Pagination follows the design's print CSS. */
export const pdfFileExportFormat = renderedFormat({
  id: "pdf-file",
  format: "pdf",
  order: 45,
  label: () => t("export.pdfFile"),
  hint: (browser) => t("export.pdfFile.hint", { browser }),
});
