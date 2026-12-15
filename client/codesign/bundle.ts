/**
 * The interface built from Open CoDesign by tools/codesign-ui/build.mjs. The file is generated and
 * never committed; the plugin release builds it from a pinned upstream commit before packaging.
 */
import type { ComponentType } from "react";
import type { Delivery } from "../chat/handoff";

/** What one mounted interface calls back into. Each mount gets its own, so none share state. */
export interface AmbleBridge {
  /** Answers upstream's `window.codesign`. */
  api: Record<string, unknown>;
  sendRequest(artifactId: string | null, request: string): Promise<Delivery>;
  /** The Amble tools upstream has no screen for: history, variants, systems, checks and the rest. */
  openTools(artifactId: string | null, create: boolean): void;
  /** The files kept beside a design, for writing into its preview. */
  assets(designId: string): import("../../shared/inline-assets").DesignAssets;
  /** A data address for one of those files, or undefined until it is loaded. */
  assetUrl(designId: string, path: string): string | undefined;
  /** The interface reports how to reload after the tools changed something. */
  ready(reload: (artifactId: string | null) => void): void;
}

export interface CodesignBundle {
  CodesignApp: ComponentType;
  styles: string;
}

/** Null in a checkout where the interface has not been built. Each call is a separate instance. */
export function loadBundle(bridge: AmbleBridge): CodesignBundle | null {
  let load: (bridge: AmbleBridge) => CodesignBundle;
  try {
    load = (require("./generated/ui.cjs") as { load: typeof load }).load;
  } catch {
    return null;
  }
  return load(bridge);
}
