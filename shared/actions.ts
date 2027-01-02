/**
 * Aggregator for every Amble Design RPC contract. Each feature owns one file under
 * shared/actions/; callers keep importing from "../shared/actions".
 */
export * from "./actions/scope";
export * from "./actions/artifacts";
export * from "./actions/guide";
export * from "./actions/presets";
export * from "./actions/stream-b";
export * from "./actions/stream-c";
export * from "./actions/stream-d";
export * from "./actions/direct-edit";
export * from "./actions/token-export";
export * from "./actions/export-file";
export * from "./actions/variants";
export * from "./actions/a11y";
export * from "./actions/files";
export * from "./actions/preview";
export * from "./actions/source-edits";
export * from "./actions/design-systems";
export * from "./actions/checks";
export * from "./actions/project";
export * from "./actions/research";
export * from "./actions/studio-state";

import { directEditOperationNames } from "./actions/direct-edit";
import { tokenExportOperationNames } from "./actions/token-export";
import { exportFileOperationNames } from "./actions/export-file";
import { variantOperationNames } from "./actions/variants";
import { a11yOperationNames } from "./actions/a11y";
import { filesOperationNames } from "./actions/files";
import { previewOperationNames } from "./actions/preview";
import { designSystemOperationNames } from "./actions/design-systems";
import { checkOperationNames } from "./actions/checks";
import { projectOperationNames } from "./actions/project";
import { researchOperationNames } from "./actions/research";
import { studioStateOperationNames } from "./actions/studio-state";
import { artifactOperationNames } from "./actions/artifacts";
import { guideOperationNames } from "./actions/guide";
import { presetOperationNames } from "./actions/presets";
import { streamBOperationNames } from "./actions/stream-b";
import { streamCOperationNames } from "./actions/stream-c";
import { streamDOperationNames } from "./actions/stream-d";

/** Names advertised to agents. Composer-only RPCs such as attachment search stay out. */
export const designAgentOperationNames = [
  ...artifactOperationNames,
  ...guideOperationNames,
  ...presetOperationNames,
  ...streamBOperationNames,
  ...streamCOperationNames,
  ...streamDOperationNames,
  ...directEditOperationNames,
  ...tokenExportOperationNames,
  ...exportFileOperationNames,
  ...variantOperationNames,
  ...a11yOperationNames,
  ...filesOperationNames,
  ...previewOperationNames,
  ...designSystemOperationNames,
  ...checkOperationNames,
  ...studioStateOperationNames,
  ...projectOperationNames,
  ...researchOperationNames,
] as const;
