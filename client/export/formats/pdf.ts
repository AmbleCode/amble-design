import { t } from "../../i18n";
import { canExportFiles, exportBrowser } from "../browser";
import { printDesign } from "../print";
import type { ExportFormat } from "../registry";

/**
 * PDF through the browser's own print dialog. The person chooses "Save as PDF" as the
 * destination, so this is never a silent export and it works on any client with a browser.
 */
export const pdfPrintExportFormat: ExportFormat = {
  id: "pdf",
  label: () => t("export.pdf"),
  hint: () => t("export.pdf.hint"),
  order: 40,
  available: ({ platform }) => platform === "web" && canExportFiles(),
  run({ html, notify }) {
    const browser = exportBrowser();
    if (!browser) return;
    printDesign(browser, html);
    notify(t("export.printing"));
  },
};
