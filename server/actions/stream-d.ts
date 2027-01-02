import {
  exportDesign,
  exportDesignDocument,
  exportDesignPptx,
  extractDesignTokensRpc,
  getExportCapabilities,
  getWorkspaceDesignSystem,
  setWorkspaceDesignSystem,
  validateDesignMdRpc,
} from "../../shared/actions/stream-d";
import { exportDesignFile } from "../../shared/actions/export-file";
import { validateDesignMd } from "../../shared/design-md";
import { extractDesignTokens } from "../../shared/design-tokens";
import { loadDesignFiles } from "../checks/design-files";
import { createExportService, type ExportService } from "../export/service";
import { createDesignFileStore } from "../files/store";
import {
  createWorkspaceDesignSystemStore,
  type WorkspaceDesignSystemStore,
} from "../system/workspace-design-system";
import type { DesignActionContext, DesignActionServer } from "./context";

/**
 * Stream D: workspace DESIGN.md baton, DESIGN.md validation, token extraction, and (when a local
 * Chromium-family browser exists) PNG and PDF export. Stores are created on first use so the
 * handlers register even when the host gave no data directory.
 */
export function registerStreamDActions(
  server: DesignActionServer,
  context: DesignActionContext,
): void {
  let baton: WorkspaceDesignSystemStore | null = null;
  let exports: ExportService | null = null;

  function dataDirectory(): string {
    if (!context.dataDirectory) throw new Error("LYRE_DESIGN_STORAGE_UNAVAILABLE");
    return context.dataDirectory;
  }
  function batonStore(): WorkspaceDesignSystemStore {
    baton ??= createWorkspaceDesignSystemStore({ dataDirectory: dataDirectory() });
    return baton;
  }
  function exportService(): ExportService {
    if (!exports) {
      const directory = dataDirectory();
      const files = createDesignFileStore({ dataDirectory: directory, service: context.service });
      exports = createExportService({
        dataDirectory: directory,
        service: context.service,
        readFiles: (scope, host, artifactId) => loadDesignFiles(files, scope, host, artifactId),
        readDesignMd: async (scope, host) => {
          const stored = await batonStore().get(scope, host);
          return stored.exists ? stored.content : null;
        },
      });
    }
    return exports;
  }

  server.handle(getWorkspaceDesignSystem, (input, host) => batonStore().get(input, host));
  server.handle(setWorkspaceDesignSystem, (input, host) =>
    batonStore().set(input, host, {
      content: input.content,
      expectedRevision: input.expectedRevision,
      source: input.source,
    }),
  );
  server.handle(validateDesignMdRpc, (input, host) =>
    input.content === undefined
      ? batonStore().validate(input, host, undefined)
      : validateDesignMd(input.content),
  );
  server.handle(extractDesignTokensRpc, (input) => extractDesignTokens(input.source, input.format));
  server.handle(getExportCapabilities, () => exportService().capabilities());
  server.handle(exportDesign, (input, host) =>
    exportService().render(input, host, {
      artifactId: input.artifactId,
      format: input.format,
      viewport: input.viewport,
    }),
  );
  server.handle(exportDesignDocument, (input, host) =>
    exportService().document(input, host, {
      artifactId: input.artifactId,
      format: input.format,
      ...(input.source === undefined ? {} : { source: input.source }),
    }),
  );
  server.handle(exportDesignFile, (input, host) =>
    exportService().file(input, host, {
      artifactId: input.artifactId,
      format: input.format,
      ...(input.viewport ? { viewport: input.viewport } : {}),
      ...(input.editable ? { editable: true } : {}),
    }),
  );
  server.handle(exportDesignPptx, (input, host) =>
    exportService().renderPptx(input, host, {
      artifactId: input.artifactId,
      ...(input.editable ? { editable: true } : {}),
    }),
  );
}
