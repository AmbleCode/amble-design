import type { PluginServerContext } from "@amble/plugin/server";
import type { DesignService } from "./design-service";
import { registerArtifactActions } from "./actions/artifacts";
import type { DesignActionContext } from "./actions/context";
import { registerDirectEditActions } from "./actions/direct-edit";
import { registerTokenExportActions } from "./actions/token-export";
import { registerA11yActions } from "./actions/a11y";
import { registerFilesActions } from "./actions/files";
import { registerPreviewActions } from "./actions/preview";
import { registerSourceEditActions } from "./actions/source-edits";
import { registerDesignSystemActions } from "./actions/design-systems";
import { registerCheckActions } from "./actions/checks";
import { registerProjectActions } from "./actions/project";
import { registerResearchActions } from "./actions/research";
import { registerStudioStateActions } from "./actions/studio-state";
import { registerVariantActions } from "./actions/variants";
import { registerGuideActions } from "./actions/guide";
import { registerPresetActions } from "./actions/presets";
import { registerStreamBActions } from "./actions/stream-b";
import { registerStreamCActions } from "./actions/stream-c";
import { registerStreamDActions } from "./actions/stream-d";
import { createDesignPresetStore } from "./presets";

export type { DesignActionContext } from "./actions/context";

/**
 * Aggregator for every Amble Design RPC handler. Each feature registers from its own file under
 * server/actions/; index.server.ts keeps calling this function.
 */
export function registerDesignActions(
  server: Pick<PluginServerContext, "handle">,
  service: DesignService,
  extras: { dataDirectory?: string; presets?: DesignActionContext["presets"] } = {},
): void {
  const context: DesignActionContext = {
    service,
    presets: extras.presets ?? createDesignPresetStore(),
    dataDirectory: extras.dataDirectory,
  };
  registerArtifactActions(server, context);
  registerGuideActions(server, context);
  registerPresetActions(server, context);
  registerStreamBActions(server, context);
  registerStreamCActions(server, context);
  registerStreamDActions(server, context);
  registerDirectEditActions(server, context);
  registerTokenExportActions(server, context);
  registerVariantActions(server, context);
  registerA11yActions(server, context);
  registerFilesActions(server, context);
  registerPreviewActions(server, context);
  registerSourceEditActions(server, context);
  registerDesignSystemActions(server, context);
  registerCheckActions(server, context);
  registerStudioStateActions(server, context);
  registerProjectActions(server, context);
  registerResearchActions(server, context);
}
