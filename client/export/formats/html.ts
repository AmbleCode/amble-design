import { t } from "../../i18n";
import { designBrowserWindow, designFileName, downloadDesign } from "../../frames";
import type { ExportFormat } from "../registry";

export const htmlExportFormat: ExportFormat = {
  id: "html",
  label: () => t("export.html"),
  hint: () => t("export.html.hint"),
  order: 10,
  available: () => designBrowserWindow() !== null,
  run({ artifact, html }) {
    const browser = designBrowserWindow();
    if (!browser) return;
    downloadDesign(browser, html, designFileName(artifact.title));
  },
};
