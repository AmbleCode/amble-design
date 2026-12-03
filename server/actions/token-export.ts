import { exportDesignTokensRpc } from "../../shared/actions";
import {
  exportDesignTokens,
  exportTokenSource,
  type TokenExportFormat,
} from "../../shared/token-export";
import type { DesignActionContext, DesignActionServer } from "./context";

export const TOKEN_EXPORT_INPUT_CODE = "LYRE_DESIGN_TOKENS_INPUT";

export function registerTokenExportActions(
  server: DesignActionServer,
  { service }: DesignActionContext,
): void {
  server.handle(exportDesignTokensRpc, async (input, context) => {
    const format = input.format as TokenExportFormat;
    if ((input.artifactId === undefined) === (input.source === undefined)) {
      throw new Error(`${TOKEN_EXPORT_INPUT_CODE}: Pass exactly one of artifactId or source.`);
    }
    if (input.source !== undefined) return exportTokenSource(input.source, format);
    const document = await service.read(input, context, input.artifactId!);
    return exportDesignTokens(document.html, format);
  });
}
