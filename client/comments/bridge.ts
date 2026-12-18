import type { CommentTarget } from "../../shared/comments";
import type { EditTarget } from "../edit/edit-target";
import type { TweakValues } from "../../shared/tweaks";
import { previewDocumentWithBridge } from "../frames";
import {
  boundedTweakValues,
  createNonce,
  envelope,
  parseInbound,
  type BridgeColors,
  type BridgeMode,
  type OutboundMessage,
  type PinSpec,
} from "./bridge-protocol";

/** What the hub needs from a preview frame: its window, read lazily because it appears late. */
export interface BridgeFrame {
  contentWindow?: { postMessage(message: unknown, targetOrigin: string): void } | null;
}

export interface BridgeSnapshot {
  /** A preview frame has loaded the runtime and answered. */
  connected: boolean;
  mode: BridgeMode;
  /** Comment ids whose element the frame could not find. */
  missing: readonly string[];
}

export interface BridgeEvents {
  pick: CommentTarget;
  "pin-click": string;
  escape: undefined;
  "edit-select": EditTarget;
  "edit-gone": string;
  "edit-text": { selector: string; tag: string; before: string; after: string };
  "edit-style": { selector: string; tag: string; property: string; value: string };
  /** A frame loaded the runtime (every srcdoc reload sends it again). */
  ready: undefined;
}

export interface PreviewBridge {
  readonly nonce: string;
  /** The srcdoc for this frame: the design plus the runtime. */
  document(html: string): string;
  dispose(): void;
}

export interface BridgeHub {
  attach(frame: BridgeFrame): PreviewBridge | null;
  /** Feed one `message` event. Returns true when it was accepted and acted on. */
  handleMessage(event: { source: unknown; origin: string; data: unknown }): boolean;
  setMode(mode: BridgeMode): void;
  setPins(pins: readonly PinSpec[], label: string, colors?: BridgeColors): void;
  focus(id: string | null): void;
  applyTweaks(values: TweakValues): void;
  /** Ask the frames to report the element at `selector` again (Edit mode). */
  inspect(selector: string): void;
  /** Ask the frames to start in-frame text editing on one element (Edit mode). */
  inlineEdit(selector: string): void;
  subscribe(listener: () => void): () => void;
  getSnapshot(): BridgeSnapshot;
  on<Name extends keyof BridgeEvents>(
    name: Name,
    listener: (payload: BridgeEvents[Name]) => void,
  ): () => void;
}

interface Entry {
  frame: BridgeFrame;
  nonce: string;
  ready: boolean;
}

const IDLE: BridgeSnapshot = { connected: false, mode: "off", missing: [] };

/**
 * Connects the panel to the sandboxed preview frames. A frame is accepted as a sender only when
 * `event.source` is that frame's own window, the origin is the opaque "null" of a sandbox without
 * same-origin, and the nonce matches (see bridge-protocol.ts). The hub remembers what the panel
 * wants (mode, pins, tweaks) and re-sends it whenever a frame reports `ready`, because every
 * srcdoc reload starts a fresh document.
 */
export function createBridgeHub(
  options: { random?: () => string | null; build?: (html: string, nonce: string) => string } = {},
): BridgeHub {
  const makeNonce = options.random ?? (() => createNonce());
  const build = options.build ?? previewDocumentWithBridge;
  const entries = new Map<string, Entry>();
  const listeners = new Set<() => void>();
  const handlers: { [Name in keyof BridgeEvents]: Set<(payload: BridgeEvents[Name]) => void> } = {
    pick: new Set(),
    "pin-click": new Set(),
    escape: new Set(),
    "edit-select": new Set(),
    "edit-gone": new Set(),
    "edit-text": new Set(),
    "edit-style": new Set(),
    ready: new Set(),
  };
  let snapshot: BridgeSnapshot = IDLE;
  let pins: readonly PinSpec[] = [];
  let pinLabel = "{n}";
  let colors: BridgeColors | undefined;
  let focusId: string | null = null;
  let tweaks: TweakValues | null = null;

  function change(next: Partial<BridgeSnapshot>): void {
    const merged = { ...snapshot, ...next };
    if (
      merged.connected === snapshot.connected &&
      merged.mode === snapshot.mode &&
      merged.missing === snapshot.missing
    ) {
      return;
    }
    snapshot = merged;
    for (const listener of listeners) listener();
  }

  function post(entry: Entry, message: OutboundMessage): void {
    try {
      entry.frame.contentWindow?.postMessage(envelope(entry.nonce, message), "*");
    } catch {
      // A frame that is going away cannot receive; the next ready resynchronizes.
    }
  }

  function sync(entry: Entry): void {
    post(entry, { type: "mode", mode: snapshot.mode });
    post(entry, { type: "pins", pins: [...pins], label: pinLabel, ...(colors ? { colors } : {}) });
    post(entry, { type: "focus", id: focusId });
    if (tweaks) post(entry, { type: "tweaks", values: tweaks });
  }

  function broadcast(message: OutboundMessage): void {
    for (const entry of entries.values()) if (entry.ready) post(entry, message);
  }

  function emit<Name extends keyof BridgeEvents>(name: Name, payload: BridgeEvents[Name]): void {
    for (const listener of handlers[name])
      (listener as (value: BridgeEvents[Name]) => void)(payload);
  }

  function reset(): void {
    pins = [];
    focusId = null;
    tweaks = null;
    colors = undefined;
    change({ connected: false, mode: "off", missing: [] });
  }

  return {
    attach(frame) {
      const nonce = makeNonce();
      if (!nonce) return null;
      const entry: Entry = { frame, nonce, ready: false };
      entries.set(nonce, entry);
      return {
        nonce,
        document: (html) => build(html, nonce),
        dispose() {
          entries.delete(nonce);
          if (entries.size === 0) reset();
          else if (![...entries.values()].some((candidate) => candidate.ready)) {
            change({ connected: false });
          }
        },
      };
    },

    handleMessage(event) {
      const source = event.source;
      if (!source || event.origin !== "null") return false;
      for (const entry of entries.values()) {
        if (entry.frame.contentWindow !== source) continue;
        const message = parseInbound(event.data, entry.nonce);
        if (!message) return false;
        switch (message.type) {
          case "ready":
            entry.ready = true;
            sync(entry);
            change({ connected: true });
            emit("ready", undefined);
            return true;
          case "escape":
            emit("escape", undefined);
            return true;
          case "pin-click":
            emit("pin-click", message.id);
            return true;
          case "pins-state":
            change({ missing: message.missing });
            return true;
          case "pick":
            // Picks only mean something while comment mode is on.
            if (snapshot.mode !== "comment") return false;
            emit("pick", message.target);
            return true;
          case "edit-select":
            // Likewise, an element report only means something while Edit mode is on.
            if (snapshot.mode !== "edit") return false;
            emit("edit-select", message.target);
            return true;
          case "edit-gone":
            if (snapshot.mode !== "edit") return false;
            emit("edit-gone", message.selector);
            return true;
          case "edit-text":
            if (snapshot.mode !== "edit") return false;
            emit("edit-text", {
              selector: message.selector,
              tag: message.tag,
              before: message.before,
              after: message.after,
            });
            return true;
          case "edit-style":
            if (snapshot.mode !== "edit") return false;
            emit("edit-style", {
              selector: message.selector,
              tag: message.tag,
              property: message.property,
              value: message.value,
            });
            return true;
        }
      }
      return false;
    },

    setMode(mode) {
      if (entries.size === 0 && mode !== "off") return;
      change({ mode });
      broadcast({ type: "mode", mode });
    },

    setPins(next, label, nextColors) {
      pins = next;
      pinLabel = label;
      colors = nextColors;
      broadcast({
        type: "pins",
        pins: [...next],
        label,
        ...(nextColors ? { colors: nextColors } : {}),
      });
    },

    focus(id) {
      focusId = id;
      broadcast({ type: "focus", id });
    },

    applyTweaks(values) {
      tweaks = boundedTweakValues(values);
      broadcast({ type: "tweaks", values: tweaks });
    },

    inspect(selector) {
      if (snapshot.mode !== "edit") return;
      broadcast({ type: "inspect", selector });
    },

    inlineEdit(selector) {
      if (snapshot.mode !== "edit") return;
      broadcast({ type: "inline-edit", selector });
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    getSnapshot: () => snapshot,

    on(name, listener) {
      handlers[name].add(listener as never);
      return () => handlers[name].delete(listener as never);
    },
  };
}

/** The hub the studio shares. Tests build their own with createBridgeHub. */
export const previewBridge: BridgeHub = createBridgeHub();

let installed = false;

/** Listen once for messages from preview frames. Web only; elsewhere there are no frames. */
export function installBridgeListener(hub: BridgeHub = previewBridge): void {
  if (installed) return;
  const target = (globalThis as { window?: unknown }).window as
    | {
        addEventListener?: (
          type: "message",
          listener: (event: { source: unknown; origin: string; data: unknown }) => void,
        ) => void;
      }
    | undefined;
  if (!target?.addEventListener) return;
  installed = true;
  target.addEventListener("message", (event) => {
    hub.handleMessage(event);
  });
}
