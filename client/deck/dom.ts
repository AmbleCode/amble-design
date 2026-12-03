/**
 * The few browser APIs the deck and tab features need (keyboard and fullscreen), behind guards so
 * the same modules load on native, where each helper does nothing.
 */

export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  target?: unknown;
  preventDefault(): void;
}

interface KeyWindow {
  addEventListener(type: "keydown", listener: (event: KeyLike) => void): void;
  removeEventListener(type: "keydown", listener: (event: KeyLike) => void): void;
}

interface FullscreenDocument {
  fullscreenElement?: unknown;
  documentElement?: { requestFullscreen?: () => Promise<void> };
  exitFullscreen?: () => Promise<void>;
  addEventListener?(type: "fullscreenchange", listener: () => void): void;
  removeEventListener?(type: "fullscreenchange", listener: () => void): void;
}

function browserWindow(): (KeyWindow & { document?: FullscreenDocument }) | null {
  const candidate = (globalThis as { window?: unknown }).window;
  if (!candidate || typeof candidate !== "object") return null;
  const value = candidate as Partial<KeyWindow>;
  return typeof value.addEventListener === "function"
    ? (candidate as KeyWindow & { document?: FullscreenDocument })
    : null;
}

/** Listen for key presses on the window. Returns the cleanup (a no-op where there is no DOM). */
export function onWindowKey(handler: (event: KeyLike) => void): () => void {
  const target = browserWindow();
  if (!target) return () => {};
  target.addEventListener("keydown", handler);
  return () => target.removeEventListener("keydown", handler);
}

/** True when the key press came from a text field, where arrows and letters belong to the field. */
export function isTypingTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const element = target as { tagName?: string; isContentEditable?: boolean };
  const tag = element.tagName?.toLowerCase();
  return (
    tag === "input" || tag === "textarea" || tag === "select" || element.isContentEditable === true
  );
}

/** Ask the browser to go fullscreen. Resolves false when it is unavailable or refused. */
export async function enterFullscreen(): Promise<boolean> {
  const doc = browserWindow()?.document;
  const request = doc?.documentElement?.requestFullscreen;
  if (!doc || typeof request !== "function") return false;
  try {
    await request.call(doc.documentElement);
    return true;
  } catch {
    return false;
  }
}

export async function leaveFullscreen(): Promise<void> {
  const doc = browserWindow()?.document;
  if (doc?.fullscreenElement && typeof doc.exitFullscreen === "function") {
    try {
      await doc.exitFullscreen();
    } catch {
      // Already out of fullscreen.
    }
  }
}

export function isFullscreen(): boolean {
  return Boolean(browserWindow()?.document?.fullscreenElement);
}

/** Called when the browser leaves fullscreen (for example the person pressed Esc). */
export function onFullscreenExit(listener: () => void): (() => void) | null {
  const doc = browserWindow()?.document;
  if (!doc?.addEventListener || !doc.removeEventListener) return null;
  const handler = () => {
    if (!doc.fullscreenElement) listener();
  };
  doc.addEventListener("fullscreenchange", handler);
  return () => doc.removeEventListener?.("fullscreenchange", handler);
}
