import type { PluginServerContext } from "@amble/plugin/server";
import type { DesignPresetStore } from "../../shared/presets";
import type { DesignService } from "../design-service";

export type DesignActionServer = Pick<PluginServerContext, "handle">;

/** What a feature's register function receives. Add fields here, never positional arguments. */
export interface DesignActionContext {
  service: DesignService;
  presets: DesignPresetStore;
  /** Plugin-owned host data directory, for features that keep their own files. */
  dataDirectory?: string;
}
