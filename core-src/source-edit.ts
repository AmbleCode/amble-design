/**
 * Open CoDesign's source-edit planner, bundled for the add-on server. The file operations around it
 * (CAS, atomic commit, undo and redo) are Amble's, over the design's own storage.
 */
export {
  analyzeSourceEdit,
  planSourceEdit,
  planSourceEditBatch,
} from "../upstream/apps/desktop/src/main/source-edit-engine";
export { minimalPatch, sha256Hex } from "../upstream/apps/desktop/src/main/source-edit-html";
export {
  SourceEditApplyBatchRequestV1,
  SourceEditApplyRequestV1,
  SourceEditHistoryRequestV1,
  SourceEditInspectRequestV1,
} from "@open-codesign/shared";
