import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ChecksCore } from "../checks/core";
import { createDesignService, type DesignService } from "../design-service";
import { createDesignFileStore } from "../files/store";
import {
  createResearchService,
  type ResearchCore,
  type ResearchRecords,
  type Slide,
} from "./service";

const scope = { projectId: "p", workspaceId: "w" };
const host = {
  amble: {
    workspaces: {
      ref: (id: string) => ({ refresh: async () => ({ id, projectId: "p", archivingAt: null }) }),
    },
  },
} as unknown as PluginHandlerContext;

const DECK = "<!doctype html><html><body><section data-slide-id='a'>A</section></body></html>";

let dataDirectory: string;
let service: DesignService;
let saved: Map<string, ResearchRecords>;
let core: ResearchCore;
let slides: Slide[];
let render: ReturnType<typeof vi.fn>;

const checks = {
  findArtifactSourceReference: () => null,
  buildStandaloneDocument: (source: string) => `STANDALONE(${source})`,
} as unknown as ChecksCore;

function make() {
  return createResearchService({
    dataDirectory,
    service,
    files: createDesignFileStore({ dataDirectory, service }),
    slides: render as never,
    core: () => core,
    checks: () => checks,
  });
}

beforeEach(async () => {
  dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-design-research-"));
  service = createDesignService({ dataDirectory, now: () => 1_700_000_000_000 });
  const snapshot = await service.snapshot(scope, host);
  await service.create(scope, host, {
    title: "Deck",
    kind: "deck",
    html: DECK,
    expectedRevision: snapshot.revision,
  });
  saved = new Map();
  slides = [
    { id: "a", title: "Slide A", fingerprint: "fa" },
    { id: "b", title: "Slide B", fingerprint: "fb" },
  ];
  render = vi.fn(async () => slides);
  core = {
    RESEARCH_SLIDES_SCRIPT: "SCRIPT",
    loadResearchStore: vi.fn(async (root: string) =>
      structuredClone(saved.get(root) ?? { sources: [], evidence: [] }),
    ),
    saveResearchStore: vi.fn(async (root: string, store: ResearchRecords) => {
      saved.set(root, structuredClone(store));
    }),
    saveSources: (store: ResearchRecords, sources: object[]) => {
      for (const source of sources) {
        const next = source as ResearchRecords["sources"][number];
        const at = store.sources.findIndex((entry) => entry.id === next.id);
        if (at >= 0) store.sources[at] = next;
        else store.sources.push(next);
      }
    },
    recordEvidence: (store: ResearchRecords, input: object) => {
      const entry = {
        id: `ev_${store.evidence.length + 1}`,
        claim: (input as { claim: string }).claim,
        kind: (input as { kind?: string }).kind ?? "fact",
        originalRead: true,
      };
      store.evidence.push(entry);
      return entry;
    },
    linkSlide: vi.fn(),
    buildSourcesMarkdown: (store: ResearchRecords, file: string, all: Slide[]) => ({
      markdown: `# Sources for ${file}: ${all.length} slides, ${store.sources.length} sources`,
      warnings: all.length > 1 ? ["two slides"] : [],
    }),
  } as unknown as ResearchCore;
});
afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
});

const researchFolder = () => path.join(dataDirectory, "p", "w", "research");

describe("research service", () => {
  test("source ids are derived from the url and the store is saved in the workspace folder", async () => {
    const research = make();
    const url = "https://example.com/report";
    const { sourceId } = await research.source(scope, host, {
      url,
      excerpt: "text",
      originalRead: true,
    });
    expect(sourceId).toBe(`src_${createHash("sha256").update(url).digest("hex").slice(0, 24)}`);
    const records = saved.get(researchFolder())!;
    expect(records.sources[0]).toMatchObject({ id: sourceId, url, title: null });
    // The same url again updates the same source.
    await research.source(scope, host, { url, excerpt: "again", title: "T", originalRead: false });
    expect(saved.get(researchFolder())!.sources).toHaveLength(1);
    expect(saved.get(researchFolder())!.sources[0]!.title).toBe("T");
  });

  test("evidence drops the scope fields before reaching the core and returns its id", async () => {
    const research = make();
    const record = vi.spyOn(core, "recordEvidence");
    const result = await research.evidence(scope, host, { ...scope, claim: "Sales grew" });
    expect(result).toEqual({ evidenceId: "ev_1", originalRead: true });
    expect(record.mock.calls[0]![1]).toEqual({ claim: "Sales grew" });
  });

  test("concurrent changes are not lost", async () => {
    const research = make();
    await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        research.source(scope, host, { url: `https://x.test/${i}`, excerpt: "e", originalRead: true }),
      ),
    );
    expect(saved.get(researchFolder())!.sources).toHaveLength(8);
  });

  test("linking finds the slide by id in the rendered deck and records it against the design", async () => {
    const research = make();
    const result = await research.link(scope, host, {
      artifactId: "deck",
      slideId: "a",
      evidenceIds: ["ev_1"],
    });
    expect(result).toEqual({ slideId: "a", title: "Slide A" });
    expect(render).toHaveBeenCalledWith("SCRIPT", `STANDALONE(${DECK})`);
    expect(core.linkSlide).toHaveBeenCalledWith(
      expect.anything(),
      "deck.html",
      slides[0],
      ["ev_1"],
    );
  });

  test("linking a slide that is not in the deck reports the defined code", async () => {
    await expect(
      make().link(scope, host, { artifactId: "deck", slideId: "zzz", evidenceIds: [] }),
    ).rejects.toThrow("LYRE_DESIGN_SLIDE_NOT_FOUND");
    expect(core.linkSlide).not.toHaveBeenCalled();
  });

  test("linking an unknown design is refused before rendering", async () => {
    await expect(
      make().link(scope, host, { artifactId: "ghost", slideId: "a", evidenceIds: [] }),
    ).rejects.toThrow("LYRE_DESIGN_ARTIFACT_NOT_FOUND");
    expect(render).not.toHaveBeenCalled();
  });

  test("export writes sources.md into the design and picks a free name next time", async () => {
    const research = make();
    const first = await research.export(scope, host, "deck");
    expect(first).toMatchObject({ path: "sources.md", warnings: ["two slides"] });
    expect(first.markdown).toContain("deck.html: 2 slides");
    const files = createDesignFileStore({ dataDirectory, service });
    expect((await files.read(scope, host, "deck", "sources.md")).content).toBe(first.markdown);
    expect((await research.export(scope, host, "deck")).path).toBe("sources-1.md");
    expect((await research.export(scope, host, "deck")).path).toBe("sources-2.md");
  }, 60_000);

  test("export without any section is refused and writes nothing", async () => {
    slides = [];
    await expect(make().export(scope, host, "deck")).rejects.toThrow("LYRE_DESIGN_SLIDE_NOT_FOUND");
    const files = createDesignFileStore({ dataDirectory, service });
    expect(await files.list(scope, host, "deck")).toEqual([]);
  });

  test("records are summarised and paged twenty at a time", async () => {
    const research = make();
    for (let i = 0; i < 25; i += 1) {
      await research.source(scope, host, { url: `https://x.test/${i}`, excerpt: "e", originalRead: true });
      await research.evidence(scope, host, { ...scope, claim: `claim ${i}` });
    }
    const page = await research.records(scope, host);
    expect(page.totalSources).toBe(25);
    expect(page.totalEvidence).toBe(25);
    expect(page.sources).toHaveLength(20);
    expect(Object.keys(page.sources[0]!).sort()).toEqual(["id", "title", "url"]);
    expect(Object.keys(page.evidence[0]!).sort()).toEqual(["claim", "id", "kind"]);
    const second = await research.records(scope, host, 20);
    expect(second.sources).toHaveLength(5);
    expect(second.evidence.map((e) => e.claim)).toEqual(["claim 20", "claim 21", "claim 22", "claim 23", "claim 24"]);
    expect((await research.records(scope, host, 100)).sources).toEqual([]);
  });

  test("a workspace the host does not list is refused before anything is read", async () => {
    const other = {
      amble: {
        workspaces: {
          ref: (id: string) => ({
            refresh: async () => ({ id, projectId: "other", archivingAt: null }),
          }),
        },
      },
    } as unknown as PluginHandlerContext;
    await expect(make().records(scope, other)).rejects.toThrow();
    expect(core.loadResearchStore).not.toHaveBeenCalled();
  });
});
