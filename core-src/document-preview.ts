/** Upstream's reader for Office documents, spreadsheets and the like. No thumbnails, no Electron. */
import { createWorkspaceDocumentPreview } from "../upstream/apps/desktop/src/main/document-preview";

export function previewDocument(absPath: string, relPath: string) {
  return createWorkspaceDocumentPreview({ absPath, relPath });
}
