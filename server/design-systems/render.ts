import { readdir } from "node:fs/promises";
import path from "node:path";
import { checkDesignSource } from "../checks";
import { findBrowser } from "../export/browser";
import { readReplaced } from "../replace-file";
import type { SystemRenderCheck } from "./service";

const MAX_FILES = 80;

async function filesUnder(root: string, prefix = "", found = new Map<string, Uint8Array>()) {
  for (const entry of await readdir(path.join(root, prefix), { withFileTypes: true })) {
    if (found.size >= MAX_FILES) break;
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    // Links are never followed out of the system's own folder.
    if (entry.isDirectory()) await filesUnder(root, relative, found);
    else if (entry.isFile() && entry.name !== "system.json") {
      found.set(relative, await readReplaced(path.join(root, relative)));
    }
  }
  return found;
}

/** Renders a system's sample in the isolated browser; null when this computer has none. */
export const renderSystemSample: SystemRenderCheck = async (request) => {
  if (!(await findBrowser())) return null;
  const report = await checkDesignSource({
    source: await readReplaced(path.join(request.workspaceRoot, request.path), "utf8"),
    path: request.path,
    viewport: request.viewport,
    steps: request.steps,
    files: await filesUnder(request.workspaceRoot),
  });
  const issues = [
    ...(report.reason ? [report.reason] : []),
    ...report.consoleErrors
      .filter((entry) => entry.level === "error")
      .map((entry) => entry.message),
    ...report.assetErrors.map((entry) => `Asset: ${entry.url}`),
  ];
  return {
    ok: issues.length === 0,
    issues,
    screenshot: report.screenshot
      ? `data:image/png;base64,${Buffer.from(report.screenshot).toString("base64")}`
      : null,
  };
};
