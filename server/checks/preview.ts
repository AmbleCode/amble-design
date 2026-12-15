/**
 * Loads one design in the isolated browser and reports what happened: a screenshot, console and
 * asset errors, layout and contrast findings, and optional click-through steps. The document and
 * its own files are served from memory on a made-up origin; everything else is refused.
 */
import { withBrowser } from "./browser";
import type { ChecksCore, Finding, LayoutIssue, PageRequest, StepResult } from "./core";

export const PREVIEW_ORIGIN = "http://design.invalid";
const DOCUMENT_URL = `${PREVIEW_ORIGIN}/index.html`;
const RUN_TIMEOUT_MS = 45_000;
const LOAD_TIMEOUT_MS = 15_000;
const SETTLE_MS = 1_200;
const MAX_ENTRIES = 50;
const MAX_HEIGHT = 4096;
const DEFAULT_VIEWPORT = { width: 1280, height: 800 };

const MIME: Record<string, string> = {
  css: "text/css",
  js: "text/javascript",
  mjs: "text/javascript",
  json: "application/json",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  woff: "font/woff",
  woff2: "font/woff2",
  html: "text/html",
  csv: "text/csv",
  md: "text/markdown",
  txt: "text/plain",
};

export function mimeType(file: string): string {
  return MIME[file.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";
}

export type RequestRoute =
  | { kind: "document" }
  | { kind: "file"; path: string }
  | { kind: "inline" }
  | { kind: "blocked" };

export function routeRequest(url: string): RequestRoute {
  if (url.startsWith("data:") || url.startsWith("blob:")) return { kind: "inline" };
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { kind: "blocked" };
  }
  if (parsed.origin !== PREVIEW_ORIGIN) return { kind: "blocked" };
  if (parsed.pathname === "/index.html") return { kind: "document" };
  try {
    return { kind: "file", path: decodeURIComponent(parsed.pathname.slice(1)) };
  } catch {
    return { kind: "blocked" };
  }
}

export interface PreviewInput {
  html: string;
  /** Supporting files by relative path. */
  files?: Map<string, Uint8Array>;
  viewport?: { width: number; height: number };
  steps?: unknown[];
  fullPage?: boolean;
}

export interface PreviewReport {
  ok: boolean;
  reason?: string;
  consoleErrors: { level: "error" | "warn"; message: string; line?: number }[];
  assetErrors: { url: string; status: number }[];
  /** Addresses the design asked for that the check refused; they may load in the live preview. */
  blockedRemote: string[];
  layoutIssues: LayoutIssue[];
  layoutWarnings: Finding[];
  notes: string[];
  metrics: { nodes: number; width: number; height: number; loadMs: number };
  visibleText: string;
  steps?: StepResult[];
  screenshot: Uint8Array | null;
}

interface ConsoleEvent {
  type(): string;
  text(): string;
  location(): { url?: string; lineNumber?: number };
}

export async function runDesignPreview(
  core: ChecksCore,
  executable: string,
  input: PreviewInput,
): Promise<PreviewReport> {
  const started = Date.now();
  const report: PreviewReport = {
    ok: false,
    consoleErrors: [],
    assetErrors: [],
    blockedRemote: [],
    layoutIssues: [],
    layoutWarnings: [],
    notes: [],
    metrics: { nodes: 0, width: 0, height: 0, loadMs: 0 },
    visibleText: "",
    screenshot: null,
  };
  const viewport = input.viewport ?? DEFAULT_VIEWPORT;
  const logged = (level: "error" | "warn", message: string, line?: number) => {
    if (report.consoleErrors.length >= MAX_ENTRIES) return;
    report.consoleErrors.push({
      level,
      message: message.slice(0, 600),
      ...(line ? { line } : {}),
    });
  };
  try {
    await withBrowser(
      { puppeteer: core.puppeteer, executable, timeoutMs: RUN_TIMEOUT_MS },
      async (browser) => {
        const page = await browser.newPage();
        await page.setViewport(viewport);
        page.on("console", (message: ConsoleEvent) => {
          const type = message.type();
          if (type !== "error" && type !== "warn" && type !== "warning") return;
          const text = message.text();
          if (text.startsWith("You are using the in-browser Babel transformer.")) return;
          const at = message.location();
          // A refused remote address is listed in blockedRemote, not as a design error.
          if (
            text.startsWith("Failed to load resource") &&
            (at.url === undefined || routeRequest(at.url).kind !== "inline")
          ) {
            return;
          }
          logged(type === "error" ? "error" : "warn", text, at.lineNumber);
        });
        page.on("pageerror", (error: unknown) => {
          logged("error", error instanceof Error ? error.message : String(error));
        });
        await page.setRequestInterception(true);
        let loaded = false;
        const serve = async (request: PageRequest) => {
          const route = routeRequest(request.url());
          if (route.kind === "inline") return request.continue();
          if (route.kind === "document") {
            if (request.isNavigationRequest() && loaded) return request.abort("aborted");
            loaded = true;
            return request.respond({
              status: 200,
              contentType: "text/html; charset=utf-8",
              body: input.html,
            });
          }
          if (request.isNavigationRequest()) return request.abort("aborted");
          if (route.kind === "blocked") {
            if (report.blockedRemote.length < MAX_ENTRIES) {
              report.blockedRemote.push(request.url().slice(0, 300));
            }
            return request.abort("blockedbyclient");
          }
          const body = input.files?.get(route.path);
          if (body) {
            return request.respond({ status: 200, contentType: mimeType(route.path), body });
          }
          if (route.path === "favicon.ico") return request.respond({ status: 204 });
          if (report.assetErrors.length < MAX_ENTRIES) {
            report.assetErrors.push({ url: route.path.slice(0, 300), status: 404 });
          }
          return request.respond({ status: 404 });
        };
        page.on("request", (request: PageRequest) => void serve(request).catch(() => {}));
        await page.goto(DOCUMENT_URL, { waitUntil: "domcontentloaded", timeout: LOAD_TIMEOUT_MS });
        await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
        if (input.steps?.length) {
          report.steps = await core.runPreviewSteps(page, input.steps);
          const failed = report.steps.find((step) => !step.ok);
          if (failed) {
            report.reason = `Step ${failed.index + 1} (${failed.action} ${failed.selector}): ${failed.reason}`;
          }
        }
        const size = await page.evaluate<{ nodes: number; width: number; height: number }>(
          "({ nodes: document.querySelectorAll('*').length, width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight })",
        );
        report.metrics = { ...size, loadMs: Date.now() - started };
        report.visibleText = String(await page.evaluate(core.collectVisibleEvidence));
        try {
          const inspection = await core.inspectLayout(page);
          report.layoutIssues = inspection.issues;
          report.notes = inspection.notes;
          report.layoutWarnings = core.layoutWarnings(inspection);
        } catch (error) {
          report.layoutWarnings = [core.layoutFailureWarning(error)];
        }
        const height = input.fullPage
          ? Math.min(MAX_HEIGHT, Math.max(viewport.height, size.height))
          : viewport.height;
        report.screenshot = await page.screenshot({
          type: "png",
          clip: { x: 0, y: 0, width: viewport.width, height },
          captureBeyondViewport: true,
        });
      },
    );
  } catch (error) {
    report.reason = error instanceof Error ? error.message : String(error);
  }
  report.ok =
    !report.reason &&
    !report.consoleErrors.some((entry) => entry.level === "error") &&
    report.assetErrors.length === 0;
  return report;
}

/**
 * The same check for a source file that is not a whole page yet, such as a design system's JSX
 * sample: the runtime wraps it with its bundled React before it is loaded.
 */
export function runSourcePreview(
  core: ChecksCore,
  executable: string,
  input: Omit<PreviewInput, "html"> & { source: string; path: string },
): Promise<PreviewReport> {
  const { source, path, ...rest } = input;
  return runDesignPreview(core, executable, {
    ...rest,
    html: core.buildPreviewDocument(source, { path }),
  });
}
