import { overlayRuntimeSource } from "./comments/overlay-runtime";

export interface DomStyleMap {
  [key: string]: string | number;
}

export interface DomFrame {
  style: DomStyleMap;
  title: string;
  setAttribute(name: string, value: string): void;
  remove(): void;
  /**
   * The frame's window. Sandboxed without same-origin it only accepts postMessage; stream B's
   * overlay work starts here.
   */
  contentWindow?: { postMessage(message: unknown, targetOrigin: string): void } | null;
}

export interface DomAnchor {
  href: string;
  download: string;
  click(): void;
  remove(): void;
}

export interface DomBlob {
  readonly size: number;
  readonly type: string;
}

export interface DesignBrowserWindow {
  document: {
    createElement(tag: "iframe"): DomFrame;
    createElement(tag: "a"): DomAnchor;
    body: { appendChild(element: unknown): void };
  };
  URL: {
    createObjectURL(blob: DomBlob): string;
    revokeObjectURL(url: string): void;
  };
  Blob: new (parts: string[], options: { type: string }) => DomBlob;
  setTimeout(callback: () => void, delay: number): number;
}

/**
 * Designs can contain script by design. The preview runs it in an opaque origin:
 * no same-origin access, no top navigation and no popups from the sandbox grant.
 */
export const PREVIEW_SANDBOX = "allow-scripts";

export function designBrowserWindow(): DesignBrowserWindow | null {
  const candidate = (globalThis as { window?: unknown }).window;
  if (!candidate || typeof candidate !== "object") return null;
  const window = candidate as Partial<DesignBrowserWindow>;
  return window.document && window.URL && window.Blob ? (candidate as DesignBrowserWindow) : null;
}

/** Store a fragment as written, but give the preview a complete document shell. */
export function previewDocument(html: string): string {
  if (/<html[\s>]/iu.test(html)) return html;
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    "<style>body{margin:0;padding:24px;font:16px/1.6 ui-sans-serif,system-ui,sans-serif;",
    "color:#18181b;background:#fff}</style></head><body>",
    html,
    "</body></html>",
  ].join("");
}

export function downloadDesign(browser: DesignBrowserWindow, html: string, name: string): void {
  const blob = new browser.Blob([html], { type: "text/html;charset=utf-8" });
  const anchor = browser.document.createElement("a");
  anchor.href = browser.URL.createObjectURL(blob);
  anchor.download = name;
  anchor.click();
  anchor.remove();
  browser.setTimeout(() => browser.URL.revokeObjectURL(anchor.href), 30_000);
}

export function designFileName(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 48);
  return `${base || "design"}.html`;
}

/**
 * Create a sandboxed, absolutely positioned preview iframe. The caller appends it to a host
 * element and removes it again; layout (size, scale) is applied through frame.style.
 */
export function createDesignFrame(browser: DesignBrowserWindow, sandbox: string): DomFrame {
  // eslint-disable-next-line react/iframe-missing-sandbox -- sandbox is set below
  const frame = browser.document.createElement("iframe");
  frame.setAttribute("sandbox", sandbox);
  frame.style.position = "absolute";
  frame.style.top = "0";
  frame.style.left = "0";
  frame.style.border = "0";
  frame.style.display = "block";
  frame.style.backgroundColor = "#ffffff";
  frame.style.transformOrigin = "0 0";
  return frame;
}

/** Thumbnails never run the design's script: an empty sandbox blocks scripts and navigation. */
export const THUMBNAIL_SANDBOX = "";

// --- Stream B: the postMessage bridge to the interactive preview ---------------------------------
//
// The panel talks to the sandboxed preview through a small runtime injected at the top of the
// srcdoc (comments/overlay-runtime.ts). The sandbox stays `allow-scripts` only: the frame has an
// opaque origin, the panel never touches its document, and the two sides exchange validated
// postMessage envelopes authenticated by the frame's window and a per-frame nonce
// (comments/bridge-protocol.ts, comments/bridge.ts). Thumbnails use THUMBNAIL_SANDBOX, run no
// script and never receive this runtime.

/**
 * The renderer's per-response CSP nonce, when the packaged host publishes one. A srcdoc frame
 * inherits the host policy, so marking the runtime tag with this nonce lets Edit and Comments work
 * on builds that predate the overlay's script hash as well as on current ones.
 */
export function hostCspNonce(): string | null {
  const value = (globalThis as { __lyreCspNonce?: unknown }).__lyreCspNonce;
  return typeof value === "string" && /^[A-Za-z0-9+/=]{16,64}$/u.test(value) ? value : null;
}

/** Put `script` as the first element of the document head so it runs before the design's script. */
export function injectPreviewScript(
  document: string,
  script: string,
  nonce?: string,
  cspNonce: string | null = null,
): string {
  // The nonce rides on an attribute: a CSP script hash covers only the element's text.
  const tag = `<script${nonce ? ` data-amble-nonce="${nonce}"` : ""}${cspNonce ? ` nonce="${cspNonce}"` : ""}>${script}</script>`;
  const head = /<head(?:\s[^>]*)?>/iu.exec(document);
  if (head)
    return (
      document.slice(0, head.index + head[0].length) +
      tag +
      document.slice(head.index + head[0].length)
    );
  const root = /<html(?:\s[^>]*)?>/iu.exec(document);
  if (root)
    return (
      document.slice(0, root.index + root[0].length) +
      tag +
      document.slice(root.index + root[0].length)
    );
  return tag + document;
}

/** The preview document with the bridge runtime for the frame identified by `nonce`. */
export function previewDocumentWithBridge(
  html: string,
  nonce: string,
  cspNonce: string | null = hostCspNonce(),
): string {
  return injectPreviewScript(previewDocument(html), overlayRuntimeSource(), nonce, cspNonce);
}
