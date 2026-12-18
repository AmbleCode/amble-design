import {
  linkProjectDesignSystem,
  loadDesignFromProject,
  saveDesignToProject,
  unlinkProjectDesignSystem,
} from "../../shared/actions/project";
import { loadDesignSystemCore } from "../design-systems/core";
import { createDesignFileStore } from "../files/store";
import { createProjectFolder, inside, workspaceRoot } from "../project/folder";
import { createStudioStateStore } from "../state/store";
import type { DesignActionContext, DesignActionServer } from "./context";

export function registerProjectActions(
  server: DesignActionServer,
  context: DesignActionContext,
): void {
  function storage() {
    if (!context.dataDirectory) throw new Error("LYRE_DESIGN_STORAGE_UNAVAILABLE");
    const options = { dataDirectory: context.dataDirectory, service: context.service };
    const files = createDesignFileStore(options);
    return {
      folder: createProjectFolder({ service: context.service, files }),
      state: createStudioStateStore(options),
    };
  }
  let made: ReturnType<typeof storage> | undefined;
  const stores = () => (made ??= storage());

  server.handle(saveDesignToProject, (input, host) => stores().folder.save(input, host, input));
  server.handle(loadDesignFromProject, (input, host) => stores().folder.load(input, host, input));
  server.handle(linkProjectDesignSystem, async (input, host) => {
    const core = loadDesignSystemCore();
    if (!core) throw new Error("LYRE_DESIGN_SYSTEMS_UNAVAILABLE");
    const root = await workspaceRoot(input, host);
    const target = input.folder ? await inside(root, input.folder) : root;
    const found = await core.scanDesignSystem(target);
    return stores().state.link(input, host, {
      folder: input.folder ?? ".",
      summary: found.summary,
      sourceFiles: found.sourceFiles,
      colors: found.colors,
      fonts: found.fonts,
      spacing: found.spacing,
      radius: found.radius,
      shadows: found.shadows,
      extractedAt: found.extractedAt,
    });
  });
  server.handle(unlinkProjectDesignSystem, async (input, host) => ({
    unlinked: await stores().state.unlink(input, host),
  }));
}
