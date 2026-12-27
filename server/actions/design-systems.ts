import {
  applyDesignSystem,
  createDesignSystem,
  exportDesignSystem,
  forkDesignSystem,
  importDesignSystem,
  importWorkspaceDesignSystem,
  listDesignSystems,
  openDesignSystemEditor,
  readDesignSystem,
  removeDesignSystem,
  resetDesignSystemSample,
  updateDesignSystem,
  validateDesignSystem,
  writeDesignSystemFile,
} from "../../shared/actions/design-systems";
import { loadDesignSystemCore } from "../design-systems/core";
import { renderSystemSample } from "../design-systems/render";
import {
  createDesignSystemService,
  type DesignSystemService,
  type SystemRenderCheck,
} from "../design-systems/service";
import { createDesignFileStore } from "../files/store";
import type { DesignActionContext, DesignActionServer } from "./context";

export {
  designSystemOperationNames,
  designSystemPanelOperationNames,
} from "../../shared/actions/design-systems";

export function registerDesignSystemActions(
  server: DesignActionServer,
  context: DesignActionContext,
  options: { render?: SystemRenderCheck } = {},
): void {
  let service: DesignSystemService | null = null;
  function systems(): DesignSystemService {
    if (service) return service;
    const { dataDirectory } = context;
    if (!dataDirectory) throw new Error("LYRE_DESIGN_STORAGE_UNAVAILABLE");
    const core = loadDesignSystemCore();
    if (!core) {
      throw new Error("LYRE_DESIGN_BUILD_MISSING: The design-system library is not built.");
    }
    service = createDesignSystemService({
      dataDirectory,
      core,
      service: context.service,
      presets: context.presets,
      files: createDesignFileStore({ dataDirectory, service: context.service }),
      render: options.render ?? renderSystemSample,
    });
    return service;
  }

  server.handle(listDesignSystems, async (input, host) => systems().list(input, host));
  server.handle(readDesignSystem, async (input, host) => systems().read(input, host, input.id));
  server.handle(createDesignSystem, async (input, host) => systems().create(input, host, input));
  server.handle(forkDesignSystem, async (input, host) =>
    systems().fork(input, host, input.id, input.name),
  );
  server.handle(writeDesignSystemFile, async (input, host) => systems().write(input, host, input));
  server.handle(validateDesignSystem, async (input, host) =>
    systems().validate(input, host, input.id),
  );
  server.handle(updateDesignSystem, async (input, host) => systems().update(input, host, input));
  server.handle(importDesignSystem, async (input, host) => systems().import(input, host, input));
  server.handle(importWorkspaceDesignSystem, async (input, host) =>
    systems().importWorkspace(input, host),
  );
  server.handle(applyDesignSystem, async (input, host) =>
    systems().apply(input, host, input.id, input.artifactId),
  );
  server.handle(removeDesignSystem, async (input, host) => systems().remove(input, host, input.id));
  server.handle(exportDesignSystem, async (input, host) => systems().export(input, host, input.id));
  server.handle(resetDesignSystemSample, async (input, host) =>
    systems().resetSample(input, host, input),
  );
  server.handle(openDesignSystemEditor, async (input, host) =>
    systems().openEditor(input, host, input.id),
  );
}
