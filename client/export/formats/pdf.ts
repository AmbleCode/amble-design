import { decodeBase64 } from "../../../shared/bytes";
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
  async run({ html, notify, buildDocument }) {
    const browser = exportBrowser();
    if (!browser) return;
    let page = html;
    if (buildDocument) {
      // The print frame has no file server, and a JSX source needs its runtime.
      const bytes = decodeBase64((await buildDocument("html")).base64);
      if (!bytes) throw new Error(t("export.error.badFile"));
      page = new TextDecoder().decode(bytes);
    }
    printDesign(browser, page);
    notify(t("export.printing"));
  },
};
