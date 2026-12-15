import type { PluginHandlerContext } from "@amble/plugin/server";
import type { DesignScope } from "../design-service";
import type { DesignFileStore } from "../files/store";

/** Every supporting file of a design, by relative path. The store bounds their number and size. */
export async function loadDesignFiles(
  store: DesignFileStore,
  scope: DesignScope,
  context: PluginHandlerContext,
  artifactId: string,
): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  for (const entry of await store.list(scope, context, artifactId)) {
    const file = await store.read(scope, context, artifactId, entry.path);
    files.set(entry.path, Buffer.from(file.content, file.encoding));
  }
  return files;
}
