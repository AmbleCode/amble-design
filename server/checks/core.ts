/**
 * The upstream logic bundled by tools/codesign-ui/build.mjs. The file is generated and never
 * committed; a checkout without it has no self-check, UI-kit or editable PowerPoint tools.
 */

export interface LaunchOptions {
  executablePath?: string;
  headless?: boolean;
  pipe?: boolean;
  userDataDir?: string;
  env?: Record<string, string | undefined>;
  args?: string[];
  signal?: AbortSignal;
  downloadBehavior?: { policy: "deny" };
}

export interface PageRequest {
  url(): string;
  isNavigationRequest(): boolean;
  respond(response: {
    status: number;
    contentType?: string;
    body?: string | Uint8Array;
  }): Promise<void>;
  abort(reason?: string): Promise<void>;
  continue(): Promise<void>;
}

export interface Page {
  setViewport(viewport: { width: number; height: number }): Promise<void>;
  setContent(html: string, options: { waitUntil: "load"; timeout: number }): Promise<void>;
  setRequestInterception(on: boolean): Promise<void>;
  on(event: string, listener: (value: never) => void): void;
  goto(url: string, options: { waitUntil: "domcontentloaded"; timeout: number }): Promise<unknown>;
  evaluate<T = unknown>(script: string | (() => T)): Promise<T>;
  screenshot(options: {
    type: "png";
    clip?: { x: number; y: number; width: number; height: number };
    captureBeyondViewport?: boolean;
  }): Promise<Uint8Array>;
}

export interface Browser {
  newPage(): Promise<Page>;
  close(): Promise<void>;
  process(): { pid?: number; kill(signal?: NodeJS.Signals): boolean } | null;
}

export interface Puppeteer {
  launch(options: LaunchOptions): Promise<Browser>;
}

export interface Finding {
  message: string;
  source?: string;
  lineno?: number;
}

export interface LayoutIssue {
  check: string;
  viewportWidth: number;
  selector: string;
  message: string;
  measured?: number;
  limit?: number;
}

export interface StepResult {
  index: number;
  action: string;
  selector: string;
  ok: boolean;
  reason?: string;
}

export interface VirtualFs {
  view(path: string): { content: string; numLines: number } | null;
  create(path: string, content: string): { path: string };
  strReplace(path: string, oldText: string, newText: string): { path: string };
  insert(path: string, line: number, text: string): { path: string };
  listDir(directory: string): string[];
}

export interface AgentTool {
  execute(id: string, params: unknown): Promise<{ details: unknown }>;
}

export interface SlideModel {
  width: number;
  height: number;
}

export interface Presentation {
  layout: string;
  title: string;
  write(options: { outputType: "nodebuffer" }): Promise<Uint8Array>;
}

export interface ExporterOptions {
  chromePath: string;
  injectTailwind: false;
  renderTimeoutMs?: number;
  viewport?: { width: number; height: number };
}

export interface ChecksCore {
  puppeteer: Puppeteer;
  PptxGenJS: new () => Presentation;
  buildPreviewDocument(source: string, options: { path?: string }): string;
  /** A source as a page that runs on its own, with the runtime a JSX source needs written in. */
  buildStandaloneDocument(source: string, options: { path?: string }): string;
  /** The file a stub page says its source lives in, or null. */
  findArtifactSourceReference(source: string): string | null;
  /** Upstream's exporters. Both launch the browser through `puppeteer`, so `guardLaunch` applies. */
  exportPng(source: string, destinationPath: string, options: ExporterOptions): Promise<unknown>;
  exportPdf(source: string, destinationPath: string, options: ExporterOptions): Promise<unknown>;
  inspectLayout(page: Page): Promise<{ issues: LayoutIssue[]; notes: string[] }>;
  layoutFailureWarning(error: unknown): Finding;
  layoutWarnings(inspection: { issues: LayoutIssue[]; notes: string[] }): Finding[];
  collectVisibleEvidence(): string;
  runPreviewSteps(page: Page, steps: unknown[]): Promise<StepResult[]>;
  makeDoneTool(
    fs: VirtualFs,
    verify: () => Promise<{ errors: Finding[]; warnings: Finding[] }>,
  ): AgentTool;
  makeDecomposeToUiKitTool(fs: VirtualFs): AgentTool;
  makeVerifyUiKitParityTool(fs: VirtualFs): AgentTool;
  makeVerifyUiKitVisualParityTool(
    fs: VirtualFs,
    render: () => Promise<{ dataUrl: string; mediaType: "image/png" }>,
    judge: () => Promise<{
      checks: { id: string; passed: boolean; reason: string }[];
      summary: string;
      gaps?: unknown[];
      costUsd: number;
    }>,
  ): AgentTool;
  STANDARD_VISUAL_PARITY_CHECKS: { id: string; question: string }[];
  renderNativeSlides(
    html: string,
    options: {
      chromePath: string;
      injectTailwind: false;
      renderTimeoutMs?: number;
      slideSelector?: string;
      embedMotionAsGif?: boolean;
    },
  ): Promise<SlideModel[]>;
  addNativeSlides(presentation: Presentation, models: SlideModel[]): string[];
}

let cached: ChecksCore | null = null;

export function loadChecksCore(): ChecksCore {
  if (!cached) {
    try {
      cached = (require("../codesign/generated/core.cjs") as { checks: ChecksCore }).checks;
    } catch (error) {
      throw new Error(
        `LYRE_DESIGN_BUILD_MISSING: This build of Amble Design has no design checks (${error instanceof Error ? error.message : String(error)}).`,
        { cause: error },
      );
    }
  }
  return cached;
}
