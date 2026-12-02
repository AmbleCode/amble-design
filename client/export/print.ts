import type { ExportBrowser } from "./browser";
import { PRINT_DONE_MESSAGE, printableDocument } from "./export-model";

/** The frame removes itself when printing finishes; this is the backstop if it never reports. */
const PRINT_FRAME_LIFETIME_MS = 10 * 60_000;

/**
 * Open the browser's print dialog for one design. This is not a silent export: the person picks
 * "Save as PDF" (or a printer) in the dialog the browser shows. The design is loaded into an
 * off-screen frame with `sandbox="allow-scripts allow-modals"` and no same-origin grant, so it can
 * print itself but cannot reach the Amble app.
 */
export function printDesign(browser: ExportBrowser, html: string): void {
  const frame = browser.document.createElement("iframe");
  // eslint-disable-next-line react/iframe-missing-sandbox -- set on the next line
  frame.setAttribute("sandbox", "allow-scripts allow-modals");
  frame.setAttribute("title", "Print preview");
  frame.setAttribute("aria-hidden", "true");
  frame.style.position = "fixed";
  frame.style.left = "-10000px";
  frame.style.top = "0";
  frame.style.width = "1024px";
  frame.style.height = "768px";
  frame.style.border = "0";
  frame.style.visibility = "hidden";
  frame.setAttribute("srcdoc", printableDocument(html));

  let timer = 0;
  const finish = () => {
    browser.removeEventListener("message", onMessage);
    browser.clearTimeout(timer);
    frame.remove();
  };
  const onMessage = (event: { source: unknown; data: unknown }) => {
    const data = event.data as { type?: unknown } | null;
    if (event.source === frame.contentWindow && data?.type === PRINT_DONE_MESSAGE) finish();
  };
  browser.addEventListener("message", onMessage);
  timer = browser.setTimeout(finish, PRINT_FRAME_LIFETIME_MS);
  browser.document.body.appendChild(frame);
}
