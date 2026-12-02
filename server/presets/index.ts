import type { DesignPresetStore } from "../../shared/presets";
import { createFilePresetStore, type FilePresetStoreOptions } from "./store";

export { createFilePresetStore, presetDirectoryCandidates } from "./store";
export type { FilePresetStoreOptions } from "./store";

/**
 * The store the RPC handlers use. Presets are read lazily from the add-on's `presets/` folder;
 * pass the install directory the host reports so the folder can be found from the bundled server.
 */
export function createDesignPresetStore(options: FilePresetStoreOptions = {}): DesignPresetStore {
  return createFilePresetStore(options);
}
