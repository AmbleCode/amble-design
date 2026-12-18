import { decodeBase64 } from "../../../shared/bytes";
import { t } from "../../i18n";
import { designBrowserWindow, designFileName, downloadDesign } from "../../frames";
import { downloadBytes, exportBrowser } from "../browser";
import type { ExportFormat } from "../registry";

export const htmlExportFormat: ExportFormat = {
  id: "html",
  label: () => t("export.html"),
  hint: () => t("export.html.hint"),
  order: 10,
  available: () => designBrowserWindow() !== null,
  async run({ artifact, html, buildDocument }) {
    const browser = designBrowserWindow();
    const target = exportBrowser();
    if (!browser || !target) return;
    if (!buildDocument) {
      const fileName = designFileName(artifact.title);
      downloadDesign(browser, html, fileName);
      return { fileName };
    }
    const built = await buildDocument("html");
    const bytes = decodeBase64(built.base64);
    if (!bytes) throw new Error(t("export.error.badFile"));
    downloadBytes(target, bytes, built.mediaType, built.fileName);
    return { fileName: built.fileName };
  },
};
