import { useCallback, useState, useSyncExternalStore } from "react";
import type { LayoutChangeEvent } from "react-native";

/** Below this studio width the phone arrangement is used, whatever the window says. */
export const COMPACT_STUDIO_WIDTH = 640;
/** Below this studio height the side panel sits beside the stage instead of under it. */
export const SHORT_STUDIO_HEIGHT = 480;
/** A short studio needs this much width to give the side panel its own column of the stage. */
export const SHORT_DRAWER_MIN_WIDTH = 480;

export interface PanelSize {
  width: number;
  height: number;
}

/** The measured size of a view, or null before its first layout. */
export function usePanelSize(): [PanelSize | null, (event: LayoutChangeEvent) => void] {
  const [size, setSize] = useState<PanelSize | null>(null);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    // A hidden panel reports zero; keep the last real size.
    if (width <= 0 || height <= 0) return;
    setSize((previous) =>
      previous && Math.abs(previous.width - width) < 1 && Math.abs(previous.height - height) < 1
        ? previous
        : { width, height },
    );
  }, []);
  return [size, onLayout];
}

interface MediaWindow {
  matchMedia?(query: string): {
    matches: boolean;
    addEventListener?(type: "change", listener: () => void): void;
    removeEventListener?(type: "change", listener: () => void): void;
  };
}

function coarseQuery() {
  return (globalThis as { window?: MediaWindow }).window?.matchMedia?.("(pointer: coarse)");
}

function watchCoarse(listener: () => void): () => void {
  const query = coarseQuery();
  query?.addEventListener?.("change", listener);
  return () => query?.removeEventListener?.("change", listener);
}

/** The primary pointer is a finger (a phone or tablet browser), so targets must be large. */
export function useTouch(): boolean {
  return useSyncExternalStore(
    watchCoarse,
    () => Boolean(coarseQuery()?.matches),
    () => false,
  );
}
