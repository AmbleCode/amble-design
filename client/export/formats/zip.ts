import { decodeBase64 } from "../../../shared/bytes";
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
  async run({ artifact, html, notify, buildDocument }) {
    const browser = exportBrowser();
    if (!browser) return;
    let name = exportFileName(artifact.title, "zip");
    let bytes: Uint8Array;
    let count: number;
    if (buildDocument) {
      const built = await buildDocument("zip");
      const decoded = decodeBase64(built.base64);
      if (!decoded) throw new Error(t("export.error.badFile"));
      [name, bytes, count] = [built.fileName, decoded, built.files];
    } else {
      const archive = buildDesignArchive({ title: artifact.title, html });
      [bytes, count] = [archive.bytes, archive.files.length];
    }
    downloadBytes(browser, bytes, "application/zip", name);
    notify(t("export.done.zip", { name, count }));
    return { fileName: name };
  },
};
