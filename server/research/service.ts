import { createHash } from "node:crypto";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { inlineExportAssets } from "../../shared/inline-assets";
import { withBrowser } from "../checks/browser";
import { loadChecksCore, type ChecksCore } from "../checks/core";
import type { DesignScope, DesignService } from "../design-service";
import { findBrowser } from "../export/browser";
import { designAssets, resolveSource, standaloneDocument } from "../export/documents";
import type { DesignFileStore } from "../files/store";

interface Source {
  id: string;
  url: string;
  title: string | null;
}
interface Evidence {
  id: string;
  claim: string;
  kind: string;
  originalRead: boolean;
}
export interface ResearchRecords {
  sources: Source[];
  evidence: Evidence[];
}
export interface Slide {
  id: string;
  title: string;
  fingerprint: string;
}
export interface ResearchCore {
  RESEARCH_SLIDES_SCRIPT: string;
  loadResearchStore(root: string): Promise<ResearchRecords>;
  saveResearchStore(root: string, store: ResearchRecords): Promise<void>;
  saveSources(store: ResearchRecords, sources: object[]): void;
  recordEvidence(store: ResearchRecords, input: object): Evidence;
  linkSlide(store: ResearchRecords, path: string, slide: Slide, evidenceIds: string[]): void;
  buildSourcesMarkdown(
    store: ResearchRecords,
    path: string,
    slides: Slide[],
  ): { markdown: string; warnings: string[] };
}

export function loadResearchCore(): ResearchCore {
  return (require("../codesign/generated/core.cjs") as { research: ResearchCore }).research;
}

const PAGE = 20;

/** The slides of a deck as a browser renders them, fingerprinted the way upstream does it. */
async function renderedSlides(script: string, document: string): Promise<Slide[]> {
  const browser = await findBrowser();
  if (!browser) {
    throw new Error("LYRE_DESIGN_EXPORT_NO_BROWSER: Install Chrome or Edge on this computer.");
  }
  const core = loadChecksCore();
  const rows = await withBrowser(
    { puppeteer: core.puppeteer, executable: browser.executable, timeoutMs: 20_000 },
    async (instance) => {
      const page = await instance.newPage();
      await page.setContent(document, { waitUntil: "load", timeout: 15_000 });
      return JSON.parse(await page.evaluate<string>(script)) as {
        id: string;
        title: string;
        semantic: string;
      }[];
    },
  );
  return rows.map(({ id, title, semantic }) => ({
    id,
    title,
    fingerprint: createHash("sha256").update(semantic).digest("hex"),
  }));
}

export function createResearchService(options: {
  dataDirectory: string;
  service: DesignService;
  files: DesignFileStore;
  /** Replaced in tests that have no browser. */
  slides?: (script: string, document: string) => Promise<Slide[]>;
  core?: () => ResearchCore;
  checks?: () => ChecksCore;
}) {
  const { service, files } = options;
  const core = options.core ?? loadResearchCore;
  const render = options.slides ?? renderedSlides;
  let queue: Promise<unknown> = Promise.resolve();
  function enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = queue.then(work, work);
    queue = result.catch(() => undefined);
    return result;
  }

  async function root(scope: DesignScope, context: PluginHandlerContext) {
    // Listing the workspace's designs is the scope check.
    await service.snapshot(scope, context);
    return path.join(
      options.dataDirectory,
      encodeURIComponent(scope.projectId),
      encodeURIComponent(scope.workspaceId),
      "research",
    );
  }

  /** One change at a time: load, change, save. */
  async function change<T>(
    scope: DesignScope,
    context: PluginHandlerContext,
    apply: (store: ResearchRecords) => T,
  ): Promise<T> {
    const folder = await root(scope, context);
    return enqueue(async () => {
      const store = await core().loadResearchStore(folder);
      const result = apply(store);
      await core().saveResearchStore(folder, store);
      return result;
    });
  }

  async function deck(scope: DesignScope, context: PluginHandlerContext, artifactId: string) {
    const { html } = await service.read(scope, context, artifactId);
    const stored = new Map<string, Uint8Array>();
    for (const entry of await files.list(scope, context, artifactId)) {
      const file = await files.read(scope, context, artifactId, entry.path);
      stored.set(entry.path, Buffer.from(file.content, file.encoding));
    }
    const checks = (options.checks ?? loadChecksCore)();
    const { source } = resolveSource(checks, html, stored);
    const page = standaloneDocument(checks, inlineExportAssets(source, designAssets(stored)));
    return { slides: await render(core().RESEARCH_SLIDES_SCRIPT, page), stored };
  }

  return {
    async source(
      scope: DesignScope,
      context: PluginHandlerContext,
      input: {
        url: string;
        title?: string;
        publisher?: string;
        publishedAt?: string;
        excerpt: string;
        locator?: string;
        originalRead: boolean;
      },
    ) {
      const sourceId = `src_${createHash("sha256").update(input.url).digest("hex").slice(0, 24)}`;
      await change(scope, context, (store) =>
        core().saveSources(store, [
          {
            id: sourceId,
            url: input.url,
            title: input.title ?? null,
            publisher: input.publisher ?? null,
            publishedAt: input.publishedAt ?? null,
            retrievedAt: new Date().toISOString(),
            excerpt: input.excerpt,
            locator: input.locator ?? null,
            originalRead: input.originalRead,
            retrieval: "native-tool",
          },
        ]),
      );
      return { sourceId };
    },

    async evidence(scope: DesignScope, context: PluginHandlerContext, input: object) {
      const { projectId: _project, workspaceId: _workspace, ...claim } = input as DesignScope;
      const saved = await change(scope, context, (store) => core().recordEvidence(store, claim));
      return { evidenceId: saved.id, originalRead: saved.originalRead };
    },

    async link(
      scope: DesignScope,
      context: PluginHandlerContext,
      input: { artifactId: string; slideId: string; evidenceIds: string[] },
    ) {
      const { slides } = await deck(scope, context, input.artifactId);
      const slide = slides.find((entry) => entry.id === input.slideId);
      if (!slide) {
        throw new Error("LYRE_DESIGN_SLIDE_NOT_FOUND: No section has that data-slide-id.");
      }
      await change(scope, context, (store) =>
        core().linkSlide(store, `${input.artifactId}.html`, slide, input.evidenceIds),
      );
      return { slideId: slide.id, title: slide.title };
    },

    async export(scope: DesignScope, context: PluginHandlerContext, artifactId: string) {
      const { slides, stored } = await deck(scope, context, artifactId);
      if (slides.length === 0) {
        throw new Error(
          "LYRE_DESIGN_SLIDE_NOT_FOUND: Use section elements with stable data-slide-id.",
        );
      }
      const store = await core().loadResearchStore(await root(scope, context));
      const built = core().buildSourcesMarkdown(store, `${artifactId}.html`, slides);
      let name = "sources.md";
      for (let index = 1; stored.has(name); index += 1) name = `sources-${index}.md`;
      await files.write(scope, context, artifactId, name, built.markdown);
      return { path: name, ...built };
    },

    async records(scope: DesignScope, context: PluginHandlerContext, offset = 0) {
      const store = await core().loadResearchStore(await root(scope, context));
      return {
        sources: store.sources
          .slice(offset, offset + PAGE)
          .map(({ id, url, title }) => ({ id, url, title })),
        evidence: store.evidence
          .slice(offset, offset + PAGE)
          .map(({ id, claim, kind }) => ({ id, claim, kind })),
        totalSources: store.sources.length,
        totalEvidence: store.evidence.length,
      };
    },
  };
}
