/**
 * Window focus and page visibility, without assuming a DOM. Native clients have neither, so they
 * are treated as always visible and never emit focus events.
 */
interface VisibilityTarget {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

interface VisibilityWindow extends VisibilityTarget {
  document?: VisibilityTarget & { visibilityState?: string };
}

function visibilityWindow(): VisibilityWindow | null {
  const candidate = (globalThis as { window?: unknown }).window;
  if (!candidate || typeof candidate !== "object") return null;
  const target = candidate as Partial<VisibilityWindow>;
  return typeof target.addEventListener === "function" ? (candidate as VisibilityWindow) : null;
}

export function isPageVisible(): boolean {
  return visibilityWindow()?.document?.visibilityState !== "hidden";
}

export type VisibilityReason = "visible" | "hidden" | "focus";

/**
 * Report when the page is hidden or shown and when the window regains focus. Returns the cleanup.
 */
export function watchVisibility(onChange: (reason: VisibilityReason) => void): () => void {
  const browser = visibilityWindow();
  if (!browser) return () => {};
  const onFocus = () => onChange("focus");
  const onVisibility = () => onChange(isPageVisible() ? "visible" : "hidden");
  browser.addEventListener("focus", onFocus);
  browser.document?.addEventListener("visibilitychange", onVisibility);
  return () => {
    browser.removeEventListener("focus", onFocus);
    browser.document?.removeEventListener("visibilitychange", onVisibility);
  };
}
