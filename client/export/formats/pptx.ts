import { decodeBase64 } from "../../../shared/bytes";
import { t } from "../../i18n";
import { canExportFiles, downloadBytes, exportBrowser } from "../browser";
import { formatBytes } from "../export-model";
import type { ExportFormat } from "../registry";

/** A PowerPoint file with one picture per slide, rendered by Chrome or Edge on the host. */
export const pptxExportFormat: ExportFormat = {
  id: "pptx",
  label: () => t("export.pptx"),
  hint: (context) => t("export.pptx.hint", { browser: context?.browser ?? "" }),
  order: 55,
  // Hidden until the host reported a local browser that can build it.
  available: ({ platform, capabilities }) =>
    platform === "web" &&
    canExportFiles() &&
    Boolean(capabilities?.render && capabilities.renderPptx),
  async run({ renderPptxOnServer, renderBrowser, notify }) {
    const browser = exportBrowser();
    if (!browser) return;
    if (!renderPptxOnServer) throw new Error(t("export.error.noRenderer"));
    notify(t("export.rendering", { browser: renderBrowser ?? "" }));
    const result = await renderPptxOnServer();
    const bytes = decodeBase64(result.base64);
    if (!bytes) throw new Error(t("export.error.badFile"));
    downloadBytes(browser, bytes, result.mediaType, result.fileName);
    notify(t("export.done.rendered", { name: result.fileName, size: formatBytes(result.bytes) }));
    return { fileName: result.fileName, warnings: result.warnings };
  },
};
