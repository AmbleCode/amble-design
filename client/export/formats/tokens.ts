import {
  TOKEN_EXPORT_NO_TOKENS,
  exportDesignTokens,
  type TokenExportFormat,
} from "../../../shared/token-export";
import { t } from "../../i18n";
import { canExportFiles, downloadBytes, exportBrowser } from "../browser";
import { exportFileName } from "../export-model";
import type { ExportFormat } from "../registry";

function tokensFormat(input: {
  id: string;
  format: TokenExportFormat;
  order: number;
  label(): string;
  hint(): string;
}): ExportFormat {
  return {
    id: input.id,
    label: input.label,
    hint: input.hint,
    order: input.order,
    available: ({ platform }) => platform === "web" && canExportFiles(),
    run({ artifact, html, notify }) {
      const browser = exportBrowser();
      if (!browser) return;
      let result;
      try {
        result = exportDesignTokens(html, input.format);
      } catch (cause) {
        if (cause instanceof Error && cause.message.startsWith(TOKEN_EXPORT_NO_TOKENS)) {
          notify(t("tokens.none"));
          return;
        }
        throw cause;
      }
      const name = exportFileName(
        `${artifact.title}-${result.fileName.replace(/\.[^.]+$/u, "")}`,
        result.fileName.split(".").pop()!,
      );
      downloadBytes(browser, result.content, result.mediaType, name);
      notify(
        result.warnings.length > 0
          ? t("tokens.doneWarnings", {
              name,
              count: result.count,
              warnings: result.warnings.length,
            })
          : t("tokens.done", { name, count: result.count }),
      );
    },
  };
}

/** The design's CSS custom properties as a stylesheet of variables. */
export const tokensCssExportFormat = tokensFormat({
  id: "tokens-css",
  format: "css",
  order: 60,
  label: () => t("tokens.css"),
  hint: () => t("tokens.css.hint"),
});

export const tokensTailwindExportFormat = tokensFormat({
  id: "tokens-tailwind",
  format: "tailwind",
  order: 61,
  label: () => t("tokens.tailwind"),
  hint: () => t("tokens.tailwind.hint"),
});

export const tokensDtcgExportFormat = tokensFormat({
  id: "tokens-dtcg",
  format: "dtcg",
  order: 62,
  label: () => t("tokens.dtcg"),
  hint: () => t("tokens.dtcg.hint"),
});
