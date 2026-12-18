import { findBrowser } from "../export/browser";
import { loadChecksCore } from "./core";
import { runSourcePreview, type PreviewInput, type PreviewReport } from "./preview";

export async function requireBrowser(): Promise<string> {
  const found = await findBrowser();
  if (!found) {
    throw new Error(
      "LYRE_DESIGN_CHECK_NO_BROWSER: Design checks need Google Chrome, Microsoft Edge, Chromium or Brave on the computer that runs Amble. Install one, or set LYRE_DESIGN_BROWSER to its executable.",
    );
  }
  return found.executable;
}

/** For other features: does this HTML or JSX source render without errors? */
export async function checkDesignSource(
  input: Omit<PreviewInput, "html"> & { source: string; path: string },
): Promise<PreviewReport> {
  return runSourcePreview(loadChecksCore(), await requireBrowser(), input);
}
