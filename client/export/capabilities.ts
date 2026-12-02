import { useSyncExternalStore } from "react";
import type { RpcOutput } from "@amble/plugin";
import type { exportDesign, exportDesignPptx } from "../../shared/actions/stream-d";

export type RenderedExport = RpcOutput<typeof exportDesign>;
export type RenderedPptx = RpcOutput<typeof exportDesignPptx>;

export interface RenderRequest {
  artifactId: string;
  format: "png" | "pdf";
  viewport: { width: number; height: number };
}

/**
 * What the computer behind this host can render. `render` is false until the probe has answered,
 * so server formats stay hidden until a browser is known to exist.
 */
export interface ExportCapabilities {
  render: boolean;
  /** "Google Chrome", "Microsoft Edge" and so on. */
  browser: string | null;
  renderDesign?: (request: RenderRequest) => Promise<RenderedExport>;
  /** Absent on a host running an older copy of the add-on. */
  renderPptx?: (request: { artifactId: string }) => Promise<RenderedPptx>;
}

export const NO_EXPORT_CAPABILITIES: ExportCapabilities = { render: false, browser: null };

const byHost = new Map<string, ExportCapabilities>();
const listeners = new Set<() => void>();

export function exportCapabilitiesFor(hostId: string): ExportCapabilities {
  return byHost.get(hostId) ?? NO_EXPORT_CAPABILITIES;
}

export function setExportCapabilities(hostId: string, next: ExportCapabilities): void {
  byHost.set(hostId, next);
  for (const listener of listeners) listener();
}

export function subscribeExportCapabilities(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Re-render when the probe learns what this host can do. */
export function useExportCapabilities(hostId: string): ExportCapabilities {
  return useSyncExternalStore(
    subscribeExportCapabilities,
    () => exportCapabilitiesFor(hostId),
    () => NO_EXPORT_CAPABILITIES,
  );
}
