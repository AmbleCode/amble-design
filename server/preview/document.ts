/** Document previews come from the generated bundle; a checkout without it says so. */
export interface DocumentPreviewCore {
  previewDocument(absPath: string, relPath: string): Promise<unknown>;
}

export function loadDocumentPreview(): DocumentPreviewCore | null {
  try {
    return (require("../codesign/generated/core.cjs") as { documentPreview: DocumentPreviewCore })
      .documentPreview;
  } catch {
    return null;
  }
}
