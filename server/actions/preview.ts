import {
  detectDesignPreview,
  getDesignPreview,
  previewDesignFile,
  seedDesignDemo,
  setDesignPreview,
} from "../../shared/actions/preview";
import { createDesignFileStore } from "../files/store";
import { loadDemoInputs } from "../preview/demo";
import { detectDevServers } from "../preview/detect";
import { loadDocumentPreview } from "../preview/document";
import { createDesignPreviewStore } from "../preview/store";
import type { DesignActionContext, DesignActionServer } from "./context";

export function registerPreviewActions(
  server: DesignActionServer,
  context: DesignActionContext,
): void {
  function storage() {
    if (!context.dataDirectory) throw new Error("LYRE_DESIGN_STORAGE_UNAVAILABLE");
    return { dataDirectory: context.dataDirectory, service: context.service };
  }
  server.handle(getDesignPreview, (input, host) =>
    createDesignPreviewStore(storage()).get(input, host, input.artifactId),
  );
  server.handle(setDesignPreview, (input, host) =>
    createDesignPreviewStore(storage()).set(input, host, input.artifactId, {
      mode: input.mode,
      url: input.url,
    }),
  );
  server.handle(detectDesignPreview, async (input, host) => {
    await context.service.read(input, host, input.artifactId);
    return { candidates: await detectDevServers() };
  });
  server.handle(seedDesignDemo, async (input, host) => {
    const core = loadDemoInputs();
    if (!core) throw new Error("LYRE_DESIGN_BUILD_MISSING: Demo inputs are not built here.");
    const inputs = core.demoInputs(input.demoId);
    if (!inputs) throw new Error("LYRE_DESIGN_DEMO_UNKNOWN: There is no such demo pack.");
    const store = createDesignFileStore(storage());
    // A pack only fills an empty design, so it never replaces someone's files.
    if ((await store.list(input, host, input.artifactId)).length > 0) {
      throw new Error("LYRE_DESIGN_DEMO_CONFLICT: This design already has files.");
    }
    for (const entry of inputs) {
      await store.write(input, host, input.artifactId, entry.path, entry.content);
    }
    return { files: inputs.map((entry) => entry.path) };
  });
  server.handle(previewDesignFile, async (input, host) => {
    const core = loadDocumentPreview();
    if (!core) throw new Error("LYRE_DESIGN_BUILD_MISSING: Document previews are not built here.");
    const file = await createDesignFileStore(storage()).locate(
      input,
      host,
      input.artifactId,
      input.path,
    );
    return (await core.previewDocument(file, input.path)) as Record<string, unknown>;
  });
}
