import type { DesignKind } from "../../shared/design";
import { previewDocument } from "../frames";
import type { ViewportId } from "../preview/viewport";

/** `landing-page.md` from a title. Same slug rule as the HTML download. */
export function exportFileName(title: string, extension: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 48);
  return `${base || "design"}.${extension}`;
}

/** The size a rendered PNG uses: the stage's device size, or 1280x800 (1280x720 for decks). */
export function exportViewport(
  viewport: ViewportId,
  kind: DesignKind,
): { width: number; height: number } {
  if (viewport === "tablet") return { width: 820, height: 1180 };
  if (viewport === "mobile") return { width: 390, height: 844 };
  return kind === "deck" ? { width: 1280, height: 720 } : { width: 1280, height: 800 };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const PRINT_DONE_MESSAGE = "amble-design-print-done";

/**
 * The design as a print-ready document for a sandboxed frame: backgrounds are kept, and once the
 * page has loaded it opens the browser's print dialog and tells the parent when that closes.
 * The frame is sandboxed with scripts and modals but no same-origin grant.
 */
export function printableDocument(html: string): string {
  const style =
    "<style>@media print{*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style>";
  const script =
    `<script>addEventListener("load",function(){setTimeout(function(){try{print()}catch(e){}` +
    `parent.postMessage({type:"${PRINT_DONE_MESSAGE}"},"*")},300)})</script>`;
  const document = previewDocument(html);
  const withStyle = /<\/head\s*>/iu.test(document)
    ? document.replace(/<\/head\s*>/iu, `${style}</head>`)
    : `${style}${document}`;
  // The last one: a bundled runtime can hold "</body>" inside its own script.
  const ends = Array.from(withStyle.matchAll(/<\/body\s*>/giu));
  const end = ends.length ? ends[ends.length - 1]!.index : undefined;
  return end === undefined
    ? `${withStyle}${script}`
    : `${withStyle.slice(0, end)}${script}${withStyle.slice(end)}`;
}
