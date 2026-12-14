import type { PluginHandlerContext } from "@amble/plugin/server";
import {
  checkDesign,
  decomposeToUiKit,
  verifyUiKitParity,
  verifyUiKitVisualParity,
} from "../../shared/actions/checks";
import { requireBrowser } from "../checks";
import { loadChecksCore } from "../checks/core";
import { createCheckTools } from "../checks/tools";
import { createDesignFileStore } from "../files/store";
import type { DesignActionContext, DesignActionServer } from "./context";

export { checkOperationNames } from "../../shared/actions/checks";

export function registerCheckActions(
  server: DesignActionServer,
  context: DesignActionContext,
): void {
  let tools: ReturnType<typeof createCheckTools> | null = null;
  function checks() {
    const { dataDirectory, service } = context;
    if (!dataDirectory) throw new Error("LYRE_DESIGN_STORAGE_UNAVAILABLE");
    tools ??= createCheckTools({
      dataDirectory,
      service,
      files: createDesignFileStore({ dataDirectory, service }),
      core: loadChecksCore,
      browser: requireBrowser,
    });
    return tools;
  }
  const target = (
    input: { projectId: string; workspaceId: string; artifactId: string },
    host: PluginHandlerContext,
  ) => ({
    scope: { projectId: input.projectId, workspaceId: input.workspaceId },
    context: host,
    artifactId: input.artifactId,
  });

  server.handle(checkDesign, (input, host) =>
    checks().check(target(input, host), {
      ...(input.viewport ? { viewport: input.viewport } : {}),
      ...(input.fullPage ? { fullPage: true } : {}),
      ...(input.steps ? { steps: input.steps } : {}),
    }),
  );
  server.handle(decomposeToUiKit, (input, host) => {
    const { projectId: _project, workspaceId: _workspace, artifactId: _artifact, ...kit } = input;
    return checks().decompose(target(input, host), kit);
  });
  server.handle(
    verifyUiKitParity,
    (input, host) => checks().parity(target(input, host), input.slug) as never,
  );
  server.handle(verifyUiKitVisualParity, (input, host) =>
    checks().visualParity(target(input, host), input),
  );
}
