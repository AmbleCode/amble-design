import { useEffect, useRef, useSyncExternalStore } from "react";
import { previewBridge, type BridgeEvents, type BridgeSnapshot } from "./bridge";

/** Live state of the preview bridge: connected, comment mode on, comments whose element is gone. */
export function useBridgeSnapshot(): BridgeSnapshot {
  return useSyncExternalStore(
    previewBridge.subscribe,
    previewBridge.getSnapshot,
    previewBridge.getSnapshot,
  );
}

/** Subscribe to one event from the preview frame for as long as the component is mounted. */
export function useBridgeEvent<Name extends keyof BridgeEvents>(
  name: Name,
  listener: (payload: BridgeEvents[Name]) => void,
): void {
  const latest = useRef(listener);
  latest.current = listener;
  useEffect(() => previewBridge.on(name, (payload) => latest.current(payload)), [name]);
}
