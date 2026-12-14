import {
  COMMENT_MAX_COORDINATE,
  COMMENT_MAX_PER_DESIGN,
  COMMENT_MAX_SELECTOR,
  COMMENT_MAX_SNIPPET,
  type CommentTarget,
  type DesignComment,
} from "../../shared/comments";
import { parseEditTarget, type EditTarget } from "../edit/edit-target";
import { TWEAK_KEY, TWEAK_MAX_KEYS, TWEAK_MAX_STRING, type TweakValues } from "../../shared/tweaks";

/**
 * The messages between the panel and the sandboxed preview frame. Everything here is plain data
 * and runs in node, so the validation can be tested without a browser.
 *
 * Every message is an envelope `{ ambleDesign: 1, nonce, type, ... }`. The nonce is generated for
 * one frame and written into its injected script (overlay-runtime.ts). The panel accepts a
 * message only from that frame's `contentWindow`, with origin "null" (the opaque origin of a
 * sandbox without same-origin), the frame's nonce and a known type. Content is still untrusted:
 * the design's own script runs inside the same frame. Every field is length-bounded and
 * type-checked here, and nothing from a message is ever used as HTML.
 */
export const BRIDGE_VERSION = 1;
const NONCE_PATTERN = /^[0-9a-f]{32}$/u;
const PIN_ID = /^c[0-9a-f]{8,16}$/u;
const TAG = /^[a-z][a-z0-9-]{0,39}$/u;
const COLOR = /^(#[0-9a-fA-F]{3,8}|rgba?\([0-9., %]{1,40}\))$/u;

export type BridgeMode = "off" | "comment" | "edit";

export interface PinSpec {
  id: string;
  number: number;
  selector: string;
  tag: string;
  snippet: string;
  point: { x: number; y: number };
  resolved: boolean;
}

export interface BridgeColors {
  accent: string;
  text: string;
}

export type OutboundMessage =
  | { type: "mode"; mode: BridgeMode }
  | { type: "pins"; pins: PinSpec[]; label: string; colors?: BridgeColors }
  | { type: "focus"; id: string | null }
  | { type: "tweaks"; values: TweakValues }
  /** Ask the frame to report one element again (after an edit reloads the document). */
  | { type: "inspect"; selector: string }
  /** Start in-frame text editing on one element (the canvas toolbar's Text action). */
  | { type: "inline-edit"; selector: string };

export type InboundMessage =
  | { type: "ready" }
  | { type: "escape" }
  | { type: "pin-click"; id: string }
  | { type: "pins-state"; missing: string[]; total: number }
  | { type: "pick"; target: CommentTarget }
  | { type: "edit-select"; target: EditTarget }
  | { type: "edit-gone"; selector: string }
  /** Text committed by the frame's inline editor, still untrusted until the host validates it. */
  | { type: "edit-text"; selector: string; tag: string; before: string; after: string }
  /** One quick style action from the frame's floating toolbar. */
  | { type: "edit-style"; selector: string; tag: string; property: string; value: string };

/** The only properties the in-frame toolbar may set, and the values it may use. */
export const TOOLBAR_STYLES: Readonly<Record<string, readonly string[]>> = {
  "font-weight": ["400", "500", "600", "700"],
  "text-align": ["left", "center", "right"],
};
const TEXT_MAX = 5000;

export function isNonce(value: unknown): value is string {
  return typeof value === "string" && NONCE_PATTERN.test(value);
}

/** 128 random bits as hex, or null when the browser has no secure random source. */
export function createNonce(
  random: { getRandomValues<T extends ArrayBufferView>(array: T): T } | null = (
    globalThis as { crypto?: { getRandomValues<T extends ArrayBufferView>(array: T): T } }
  ).crypto ?? null,
): string | null {
  if (!random?.getRandomValues) return null;
  const bytes = new Uint8Array(16);
  random.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function envelope<Message extends OutboundMessage>(nonce: string, message: Message) {
  return { ambleDesign: BRIDGE_VERSION, nonce, ...message };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max
    ? value
    : null;
}

function parseTarget(message: Record<string, unknown>): CommentTarget | null {
  const { selector, tag, snippet, point, rect } = message;
  if (typeof selector !== "string" || !selector || selector.length > COMMENT_MAX_SELECTOR)
    return null;
  if (typeof tag !== "string" || !TAG.test(tag)) return null;
  if (typeof snippet !== "string" || snippet.length > COMMENT_MAX_SNIPPET) return null;
  if (!isRecord(point) || !isRecord(rect)) return null;
  const x = finiteNumber(point.x, 0, 1);
  const y = finiteNumber(point.y, 0, 1);
  const left = finiteNumber(rect.left, -COMMENT_MAX_COORDINATE, COMMENT_MAX_COORDINATE);
  const top = finiteNumber(rect.top, -COMMENT_MAX_COORDINATE, COMMENT_MAX_COORDINATE);
  const width = finiteNumber(rect.width, 0, COMMENT_MAX_COORDINATE);
  const height = finiteNumber(rect.height, 0, COMMENT_MAX_COORDINATE);
  if ([x, y, left, top, width, height].some((value) => value === null)) return null;
  return {
    selector,
    tag,
    snippet,
    point: { x: x!, y: y! },
    rect: { left: left!, top: top!, width: width!, height: height! },
  };
}

/**
 * Validate one received message. `nonce` is the expected value for the frame it came from. The
 * caller has already checked the sender window and origin. Returns null for anything else.
 */
export function parseInbound(data: unknown, nonce: string): InboundMessage | null {
  if (!isRecord(data) || data.ambleDesign !== BRIDGE_VERSION || data.nonce !== nonce) return null;
  switch (data.type) {
    case "ready":
    case "escape":
      return { type: data.type };
    case "pin-click":
      return typeof data.id === "string" && PIN_ID.test(data.id)
        ? { type: "pin-click", id: data.id }
        : null;
    case "pins-state": {
      const total = finiteNumber(data.total, 0, COMMENT_MAX_PER_DESIGN);
      if (total === null || !Array.isArray(data.missing)) return null;
      if (data.missing.length > COMMENT_MAX_PER_DESIGN) return null;
      if (!data.missing.every((id) => typeof id === "string" && PIN_ID.test(id))) return null;
      return { type: "pins-state", missing: data.missing as string[], total };
    }
    case "pick": {
      const target = parseTarget(data);
      return target ? { type: "pick", target } : null;
    }
    case "edit-select": {
      const target = parseEditTarget(data);
      return target ? { type: "edit-select", target } : null;
    }
    case "edit-gone":
      return typeof data.selector === "string" &&
        data.selector.length > 0 &&
        data.selector.length <= COMMENT_MAX_SELECTOR
        ? { type: "edit-gone", selector: data.selector }
        : null;
    case "edit-text": {
      const selector = boundedSelector(data.selector);
      if (!selector) return null;
      if (typeof data.tag !== "string" || !TAG.test(data.tag)) return null;
      if (typeof data.before !== "string" || typeof data.after !== "string") return null;
      if (data.before.length > TEXT_MAX || data.after.length > TEXT_MAX) return null;
      return { type: "edit-text", selector, tag: data.tag, before: data.before, after: data.after };
    }
    case "edit-style": {
      const selector = boundedSelector(data.selector);
      if (!selector) return null;
      if (typeof data.tag !== "string" || !TAG.test(data.tag)) return null;
      if (typeof data.property !== "string" || typeof data.value !== "string") return null;
      const allowed = TOOLBAR_STYLES[data.property];
      if (!allowed || !allowed.includes(data.value)) return null;
      return {
        type: "edit-style",
        selector,
        tag: data.tag,
        property: data.property,
        value: data.value,
      };
    }
    default:
      return null;
  }
}

function boundedSelector(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 && value.length <= COMMENT_MAX_SELECTOR
    ? value
    : null;
}

/** The pins to draw for the comments that point at an element. */
export function pinSpecs(comments: readonly DesignComment[]): PinSpec[] {
  const pins: PinSpec[] = [];
  for (const comment of comments) {
    if (!comment.target) continue;
    pins.push({
      id: comment.id,
      number: comment.number,
      selector: comment.target.selector,
      tag: comment.target.tag,
      snippet: comment.target.snippet,
      point: comment.target.point,
      resolved: comment.status === "resolved",
    });
    if (pins.length >= COMMENT_MAX_PER_DESIGN) break;
  }
  return pins;
}

export function safeColors(accent: string, text: string): BridgeColors | undefined {
  return COLOR.test(accent) && COLOR.test(text) ? { accent, text } : undefined;
}

/** Flat, bounded set of tweak values the frame may apply. */
export function boundedTweakValues(values: TweakValues): TweakValues {
  const out: TweakValues = {};
  for (const [key, value] of Object.entries(values).slice(0, TWEAK_MAX_KEYS)) {
    if (!TWEAK_KEY.test(key)) continue;
    if (typeof value === "string" && value.length > TWEAK_MAX_STRING) continue;
    if (typeof value === "number" && !Number.isFinite(value)) continue;
    out[key] = value;
  }
  return out;
}
