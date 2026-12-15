import { designSourceEdit, sourceEditOperationNames } from "../../shared/actions/source-edits";
import { createDesignFileStore } from "../files/store";
import { loadSourceEditCore } from "../source-edit/core";
import { createSourceEditService, type SourceEditService } from "../source-edit/service";
import type { DesignActionContext, DesignActionServer } from "./context";

export { sourceEditOperationNames };

export function registerSourceEditActions(
  server: DesignActionServer,
  context: DesignActionContext,
): void {
  // One instance, so the undo stacks last as long as the add-on runs.
  let edits: SourceEditService | null = null;
  server.handle(designSourceEdit, (input, host) => {
    if (!context.dataDirectory) throw new Error("LYRE_DESIGN_STORAGE_UNAVAILABLE");
    edits ??= createSourceEditService({
      service: context.service,
      files: createDesignFileStore({
        dataDirectory: context.dataDirectory,
        service: context.service,
      }),
      core: loadSourceEditCore(),
    });
    return edits.run(input, host, input.method, input.request);
  });
}
