// Upstream logic behind the screenshot self-check, the UI-kit tools and the exports.
// Bundled by tools/codesign-ui/build.mjs into server/codesign/generated/core.cjs.
export { default as puppeteer } from "puppeteer-core";
export { default as PptxGenJS } from "pptxgenjs";
export {
  buildPreviewDocument,
  buildStandaloneDocument,
  findArtifactSourceReference,
} from "@open-codesign/runtime";
export {
  inspectLayout,
  layoutFailureWarning,
  layoutWarnings,
} from "../upstream/apps/desktop/src/main/layout-probe";
export {
  boundedPreview,
  collectVisibleEvidence,
  runPreviewSteps,
} from "../upstream/apps/desktop/src/main/preview-interactions";
export { makeDoneTool } from "../upstream/packages/core/src/tools/done";
export { makeDecomposeToUiKitTool } from "../upstream/packages/core/src/tools/decompose-to-ui-kit";
export { makeVerifyUiKitParityTool } from "../upstream/packages/core/src/tools/verify-ui-kit-parity";
export {
  makeVerifyUiKitVisualParityTool,
  STANDARD_VISUAL_PARITY_CHECKS,
} from "../upstream/packages/core/src/tools/verify-ui-kit-visual-parity";
export { exportPdf } from "../upstream/packages/exporters/src/pdf";
export { exportPng } from "../upstream/packages/exporters/src/png";
export { renderNativeSlides } from "../upstream/packages/exporters/src/pptx-native";
export { addNativeSlides } from "../upstream/packages/exporters/src/pptx-model";
