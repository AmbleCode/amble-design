import { designBrowserWindow } from "../frames";

/**
 * The slice of `window` that file and print exports use. `designBrowserWindow()` in frames.ts
 * models string downloads only; binary downloads and the print frame need a little more, so this
 * file widens the same object instead of changing the shared interface.
 */
export interface ExportAnchor {
  href: string;
  download: string;
  click(): void;
  remove(): void;
}

export interface ExportFrame {
  style: Record<string, string | number>;
  setAttribute(name: string, value: string): void;
  remove(): void;
  contentWindow?: unknown;
}

export interface ExportBrowser {
  document: {
    createElement(tag: "a"): ExportAnchor;
    createElement(tag: "iframe"): ExportFrame;
    body: { appendChild(element: unknown): void };
  };
  URL: { createObjectURL(blob: unknown): string; revokeObjectURL(url: string): void };
  Blob: new (parts: (string | Uint8Array)[], options: { type: string }) => unknown;
  setTimeout(callback: () => void, delay: number): number;
  clearTimeout(handle: number): void;
  addEventListener(
    type: "message",
    listener: (event: { source: unknown; data: unknown }) => void,
  ): void;
  removeEventListener(
    type: "message",
    listener: (event: { source: unknown; data: unknown }) => void,
  ): void;
}

/** The browser window, or null on native clients and in tests without a DOM. */
export function exportBrowser(): ExportBrowser | null {
  return designBrowserWindow() as unknown as ExportBrowser | null;
}

/** True when this client can save a file or open a print dialog. */
export function canExportFiles(): boolean {
  return exportBrowser() !== null;
}

export function downloadBytes(
  browser: ExportBrowser,
  data: string | Uint8Array,
  mediaType: string,
  fileName: string,
): void {
  const blob = new browser.Blob([data], { type: mediaType });
  const anchor = browser.document.createElement("a");
  anchor.href = browser.URL.createObjectURL(blob);
  anchor.download = fileName;
  anchor.click();
  anchor.remove();
  browser.setTimeout(() => browser.URL.revokeObjectURL(anchor.href), 30_000);
}
