import {
  deleteDesignFile,
  listDesignFiles,
  readDesignFile,
  writeDesignFile,
} from "../../shared/actions/files";
import { createDesignFileStore, type DesignFileStore } from "../files/store";
import type { DesignActionContext, DesignActionServer } from "./context";

export function registerFilesActions(
  server: DesignActionServer,
  context: DesignActionContext,
): void {
  let store: DesignFileStore | null = null;
  function files(): DesignFileStore {
    if (!context.dataDirectory) throw new Error("LYRE_DESIGN_STORAGE_UNAVAILABLE");
    store ??= createDesignFileStore({
      dataDirectory: context.dataDirectory,
      service: context.service,
    });
    return store;
  }
  server.handle(listDesignFiles, async (input, host) => ({
    files: await files().list(input, host, input.artifactId),
  }));
  server.handle(readDesignFile, (input, host) =>
    files().read(input, host, input.artifactId, input.path),
  );
  server.handle(writeDesignFile, (input, host) =>
    files().write(input, host, input.artifactId, input.path, input.content, input.encoding),
  );
  server.handle(deleteDesignFile, async (input, host) => ({
    removed: await files().remove(input, host, input.artifactId, input.path),
  }));
}
