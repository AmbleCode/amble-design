import { htmlToMarkdown } from "../../../shared/html-to-markdown";
import { t } from "../../i18n";
import { canExportFiles, downloadBytes, exportBrowser } from "../browser";
import { exportFileName } from "../export-model";
import type { ExportFormat } from "../registry";

export const markdownExportFormat: ExportFormat = {
  id: "markdown",
  label: () => t("export.markdown"),
  hint: () => t("export.markdown.hint"),
  order: 20,
  available: ({ platform }) => platform === "web" && canExportFiles(),
  run({ artifact, html, notify }) {
    const browser = exportBrowser();
    if (!browser) return;
    const markdown = htmlToMarkdown(html, {
      title: artifact.title,
      deck: artifact.kind === "deck",
    });
    // Thrown, not noted: nothing was saved, and both export screens show errors.
    if (!markdown.trim()) throw new Error(t("export.markdown.empty"));
    const name = exportFileName(artifact.title, "md");
    downloadBytes(browser, markdown, "text/markdown;charset=utf-8", name);
    notify(t("export.done.file", { name }));
    return { fileName: name };
  },
};
