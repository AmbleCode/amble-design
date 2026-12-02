import { buildDesignArchive } from "../../../shared/export-assets";
import { t } from "../../i18n";
import { canExportFiles, downloadBytes, exportBrowser } from "../browser";
import { exportFileName } from "../export-model";
import type { ExportFormat } from "../registry";

export const zipExportFormat: ExportFormat = {
  id: "zip",
  label: () => t("export.zip"),
  hint: () => t("export.zip.hint"),
  order: 30,
  available: ({ platform }) => platform === "web" && canExportFiles(),
  run({ artifact, html, notify }) {
    const browser = exportBrowser();
    if (!browser) return;
    const archive = buildDesignArchive({ title: artifact.title, html });
    const name = exportFileName(artifact.title, "zip");
    downloadBytes(browser, archive.bytes, "application/zip", name);
    notify(t("export.done.zip", { name, count: archive.files.length }));
  },
};
