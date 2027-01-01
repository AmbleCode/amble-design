import type { PluginServerContext } from "@amble/plugin/server";
import { setBundledBrowser } from "./server/export/bundled-browser";
import { createDesignService } from "./server/design-service";
import { registerDesignActions } from "./server/actions";
import { createDesignPresetStore } from "./server/presets";

export default function contribute(server: PluginServerContext) {
  const dataDirectory = server.host?.dataDirectory;
  if (!dataDirectory) throw new Error("LYRE_DESIGN_STORAGE_UNAVAILABLE");
  const service = createDesignService({ dataDirectory });
  // Presets are files beside this add-on. The bundled server cannot find them by itself, so use the
  // install directory the host reports (hosts that predate it fall back to LYRE_DESIGN_PRESETS_DIRECTORY).
  // `pluginDirectory` is typed in newer @amble/plugin builds; read it structurally so this file
  // also type-checks against the published 0.11.2 declarations.
  const host = server.host as { pluginDirectory?: string } | undefined;
  const presets = createDesignPresetStore({ pluginDirectory: host?.pluginDirectory });
  setBundledBrowser({ pluginDirectory: host?.pluginDirectory, dataDirectory });
  registerDesignActions(server, service, { dataDirectory, presets });
  return () => {};
}
