/**
 * The self-check and UI-kit tools. The checks and file formats are upstream's own; the person's
 * agent supplies every judgement, so nothing here calls a model.
 */
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import type { DesignScope, DesignService } from "../design-service";
import { pruneExports } from "../export/render";
import type { DesignFileStore } from "../files/store";
import type { ChecksCore, Finding } from "./core";
import { loadDesignFiles } from "./design-files";
import { runDesignPreview, type PreviewInput, type PreviewReport } from "./preview";
import { createVirtualFs } from "./virtual-fs";

const KIT_VIEWPORT = { width: 1440, height: 900 };

export interface CheckToolsOptions {
  service: Pick<DesignService, "read">;
  files: DesignFileStore;
  dataDirectory: string;
  core(): ChecksCore;
  browser(): Promise<string>;
  preview?: typeof runDesignPreview;
}

interface Target {
  scope: DesignScope;
  context: PluginHandlerContext;
  artifactId: string;
}

/** What the design check found, in the shape upstream's `done` tool expects of its runtime. */
export function runtimeFindings(report: PreviewReport): {
  errors: Finding[];
  warnings: Finding[];
} {
  const errors: Finding[] = [];
  const warnings: Finding[] = [];
  for (const entry of report.consoleErrors) {
    (entry.level === "error" ? errors : warnings).push({
      message: entry.message,
      source: `console.${entry.level}`,
      ...(entry.line ? { lineno: entry.line } : {}),
    });
  }
  for (const asset of report.assetErrors) {
    errors.push({ message: `resource failed: ${asset.url}`, source: "requestfailed" });
  }
  if (report.reason) errors.push({ message: report.reason, source: "load" });
  warnings.push(...report.layoutWarnings);
  for (const note of report.notes) warnings.push({ message: note, source: "layout" });
  return { errors, warnings };
}

export function createCheckTools(options: CheckToolsOptions) {
  const preview = options.preview ?? runDesignPreview;
  const exportsDirectory = path.join(options.dataDirectory, "exports");

  async function load({ scope, context, artifactId }: Target) {
    const document = await options.service.read(scope, context, artifactId);
    const files = await loadDesignFiles(options.files, scope, context, artifactId);
    const text: [string, string][] = [["index.html", document.html]];
    for (const [name, body] of files) {
      if (/\.(md|html?|css|jsx?|tsx?|json|svg|txt|csv)$/iu.test(name)) {
        text.push([name, Buffer.from(body).toString("utf8")]);
      }
    }
    return { document, files, fs: createVirtualFs(text) };
  }

  async function keep(name: string, png: Uint8Array): Promise<string> {
    await mkdir(exportsDirectory, { recursive: true });
    const file = path.join(exportsDirectory, `${name}-${randomUUID().slice(0, 8)}.png`);
    await writeFile(file, png);
    await pruneExports(exportsDirectory);
    return file;
  }

  async function capture(name: string, input: PreviewInput) {
    const report = await preview(options.core(), await options.browser(), input);
    if (!report.screenshot) {
      throw new Error(
        `LYRE_DESIGN_CHECK_FAILED: ${report.reason ?? "No screenshot was produced."}`,
      );
    }
    return { path: await keep(name, report.screenshot), png: report.screenshot };
  }

  const dataUrl = (png: Uint8Array) =>
    `data:image/png;base64,${Buffer.from(png).toString("base64")}`;

  return {
    async check(target: Target, input: Pick<PreviewInput, "viewport" | "steps" | "fullPage">) {
      const { document, files, fs } = await load(target);
      const report = await preview(options.core(), await options.browser(), {
        ...input,
        html: document.html,
        files,
      });
      const done = await options
        .core()
        .makeDoneTool(fs, async () => runtimeFindings(report))
        .execute("check", { path: "index.html" });
      const details = done.details as {
        status: "ok" | "has_errors";
        errors: Finding[];
        warnings?: Finding[];
      };
      return {
        status: details.status,
        errors: details.errors,
        warnings: details.warnings ?? [],
        blockedRemote: report.blockedRemote,
        layoutIssues: report.layoutIssues,
        metrics: report.metrics,
        visibleText: report.visibleText,
        ...(report.steps ? { steps: report.steps } : {}),
        screenshotPath: report.screenshot
          ? await keep(`${target.artifactId.slice(0, 48)}-check`, report.screenshot)
          : null,
      };
    },

    async decompose(target: Target, input: Record<string, unknown>) {
      const { fs } = await load(target);
      const result = await options.core().makeDecomposeToUiKitTool(fs).execute("kit", input);
      for (const [file, content] of fs.written) {
        // The generated notes name the source project; people see Amble Design.
        const body = /(README\.md|manifest\.json)$/u.test(file)
          ? content.replace(/open-codesign/giu, "Amble Design")
          : content;
        await options.files.write(target.scope, target.context, target.artifactId, file, body);
      }
      const details = result.details as {
        slug: string;
        componentCount: number;
        tokenCount: number;
        outputPaths: string[];
      };
      return {
        slug: details.slug,
        componentCount: details.componentCount,
        tokenCount: details.tokenCount,
        files: details.outputPaths,
      };
    },

    async parity(target: Target, slug: string) {
      const { fs } = await load(target);
      const result = await options.core().makeVerifyUiKitParityTool(fs).execute("parity", { slug });
      return result.details;
    },

    async visualParity(
      target: Target,
      input: {
        slug: string;
        checks?: { id: string; passed: boolean; reason: string }[];
        summary?: string;
        gaps?: unknown[];
      },
    ) {
      const { document, files, fs } = await load(target);
      const prefix = `ui_kits/${input.slug}/`;
      const kit = fs.view(`${prefix}index.html`);
      if (!kit) {
        throw new Error(
          "LYRE_DESIGN_KIT_NOT_FOUND: Write the UI kit with decompose_to_ui_kit first.",
        );
      }
      const kitFiles = new Map(
        [...files]
          .filter(([name]) => name.startsWith(prefix))
          .map(([name, body]) => [name.slice(prefix.length), body]),
      );
      const source = await capture("kit-source", {
        html: document.html,
        files,
        viewport: KIT_VIEWPORT,
      });
      const candidate = await capture("kit-candidate", {
        html: kit.content,
        files: kitFiles,
        viewport: KIT_VIEWPORT,
      });
      const paths = {
        sourceScreenshotPath: source.path,
        candidateScreenshotPath: candidate.path,
      };
      const core = options.core();
      const answers = input.checks;
      if (!answers) {
        return {
          status: "needs_judgement" as const,
          ...paths,
          questions: core.STANDARD_VISUAL_PARITY_CHECKS.map(({ id, question }) => ({
            id,
            question,
          })),
        };
      }
      fs.create("source.png", dataUrl(source.png));
      const result = await core
        .makeVerifyUiKitVisualParityTool(
          fs,
          async () => ({ dataUrl: dataUrl(candidate.png), mediaType: "image/png" }),
          async () => ({
            checks: answers,
            summary: input.summary ?? "Judged by the agent from both screenshots.",
            gaps: input.gaps ?? [],
            costUsd: 0,
          }),
        )
        .execute("visual", { slug: input.slug });
      const { judgeCostUsd: _cost, ...report } = result.details as Record<string, unknown> & {
        status: "verified" | "needs_review" | "needs_iteration" | "failed";
      };
      return { status: report.status as "verified", ...paths, report };
    },
  };
}
