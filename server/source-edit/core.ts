/** Types and loader for the generated planner (see core-src/source-edit.ts). */

export interface SourceEditRequest {
  designId: string;
  path: string;
  selectionMode?: string;
  previewRevision: string;
  expectedContent: string;
  expectedSourceHash: string;
}

export interface SourceEditPlan {
  schemaVersion: 1;
  status: "applied" | "rejected";
  reason?: string;
  message?: string;
  path: string;
  content: string;
  sourceHash: string;
  [key: string]: unknown;
}

export interface SourceEditAnalysis {
  status: "ready" | "rejected";
  sourceHash: string;
  [key: string]: unknown;
}

interface Schema {
  safeParse(value: unknown): { success: true; data: SourceEditRequest } | { success: false };
}

export interface SourceEditCore {
  analyzeSourceEdit(input: {
    path: string;
    source: string;
    selectionMode?: string;
  }): SourceEditAnalysis;
  planSourceEdit(input: Record<string, unknown>): SourceEditPlan;
  planSourceEditBatch(input: Record<string, unknown>): SourceEditPlan;
  minimalPatch(before: string, after: string): unknown;
  sha256Hex(content: string): string;
  SourceEditInspectRequestV1: Schema;
  SourceEditApplyRequestV1: Schema;
  SourceEditApplyBatchRequestV1: Schema;
  SourceEditHistoryRequestV1: Schema;
}

/** Null in a checkout where the add-on has not been built. */
export function loadSourceEditCore(): SourceEditCore | null {
  try {
    return (require("../codesign/generated/core.cjs") as { sourceEdit: SourceEditCore }).sourceEdit;
  } catch {
    return null;
  }
}
