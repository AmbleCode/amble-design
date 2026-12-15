import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const root = fileURLToPath(new URL("../../", import.meta.url));
const presets = path.join(root, "presets");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

/** Same extensions the importer drops (scripts/presets-import-lib.mjs BINARY). */
const BINARY = /\.(png|jpe?g|gif|webp|avif|ico|mp4|webm|mp3|wav|woff2?|ttf|otf|zip|pdf)$/iu;

interface Item {
  id: string;
  kind: string;
  name: string;
  summary: string;
  license: string;
  category: string;
  fileCount: number;
  entry: string | null;
  creatable: boolean;
  bytes: number;
}
interface Entry {
  id: string;
  license: string;
  copyright?: string;
  sourcePath?: string;
  files: string[];
  sha256: string;
  bytes: number;
}
const index = JSON.parse(read("presets/index.json")) as {
  counts: Record<string, number>;
  items: Item[];
};
const provenance = JSON.parse(read("presets/provenance.json")) as {
  commit: string;
  sources: { repository: string; commit: string; license: string }[];
  upstreamCounts: Record<string, number>;
  skippedSkills: { id: string; license: string | null; reason: string }[];
  skippedTemplates: { id: string; bytes: number; reason: string }[];
  systems: Entry[];
  skills: Entry[];
  templates: Entry[];
  marketplace: {
    count: number;
    ids: string[];
    skipped: { id: string; reason: string }[];
    sources: { repository: string; commit: string; license: string; listings: string[] }[];
  };
  craft: Entry[];
  scaffolds: Entry[];
};

/** The 71 template ids that shipped before the catalogue grew. They must stay. */
const OLD_TEMPLATES = [
  "audio-jingle",
  "blog-post",
  "contact-widget",
  "critique",
  "dashboard",
  "dating-web",
  "dcf-valuation",
  "digital-eguide",
  "docs-page",
  "email-marketing",
  "eng-runbook",
  "finance-report",
  "flowai-live-dashboard-template",
  "gamified-app",
  "hr-onboarding",
  "html-ppt-course-module",
  "html-ppt-graphify-dark-graph",
  "html-ppt-hermes-cyber-terminal",
  "html-ppt-knowledge-arch-blueprint",
  "html-ppt-obsidian-claude-gradient",
  "html-ppt-pitch-deck",
  "html-ppt-presenter-mode-reveal",
  "html-ppt-product-launch",
  "html-ppt-taste-brutalist",
  "html-ppt-taste-editorial",
  "html-ppt-tech-sharing",
  "html-ppt-testing-safety-alert",
  "html-ppt-weekly-report",
  "html-ppt-xhs-pastel-card",
  "html-ppt-xhs-white-editorial",
  "html-ppt-zhangzara-biennale-yellow",
  "html-ppt-zhangzara-bold-poster",
  "html-ppt-zhangzara-cartesian",
  "html-ppt-zhangzara-raw-grid",
  "html-ppt-zhangzara-retro-zine",
  "image-poster",
  "invoice",
  "kami-deck",
  "kami-landing",
  "kanban-board",
  "magazine-poster",
  "meeting-notes",
  "mobile-app",
  "mobile-onboarding",
  "motion-frames",
  "orbit-github",
  "orbit-gmail",
  "orbit-linear",
  "orbit-notion",
  "pm-spec",
  "pricing-page",
  "saas-landing",
  "simple-deck",
  "social-carousel",
  "sprite-animation",
  "team-okrs",
  "trading-analysis-dashboard-template",
  "video-shortform",
  "waitlist-page",
  "web-prototype",
  "web-prototype-taste-brutalist",
  "web-prototype-taste-editorial",
  "web-prototype-taste-soft",
  "webgl-experience",
  "weekly-update",
  "wireframe-annotated",
  "wireframe-greybox",
  "wireframe-mobile-flow",
  "wireframe-sketch",
  "worker-visualizer",
  "x-research",
];
const byKind = (kind: string) => index.items.filter((item) => item.kind === kind);
/** Amble Marketplace listings converted into read-only templates (scripts/import-marketplace-templates.mjs). */
const MARKETPLACE_PREFIX = "marketplace-";
const MARKETPLACE_COUNT = 37;
const OPEN_DESIGN_TEMPLATES = 108;
const OPEN_DESIGN_SYSTEMS = 152;
/** Open CoDesign's templates folder: brand references, method skills, scaffolds and snippets. */
const BRAND_PREFIX = "brand-";
const BRAND_COUNT = 25;
const METHOD_SKILLS = [
  "accessibility-states",
  "app-shell-navigation",
  "artifact-composition",
  "chart-rendering",
  "cjk-typography",
  "craft-polish",
  "data-viz-recharts",
  "design-reference-to-html",
  "design-system-baton",
  "empty-states",
  "form-layout",
  "frontend-design-anti-slop",
  "loading-skeleton",
  "mobile-mock",
  "motion-video",
  "pitch-deck",
  "responsive-layout",
  "surface-elevation",
];
const SNIPPETS = [
  "calendar",
  "chart-svg",
  "chat-ui",
  "dashboard",
  "data-table",
  "editorial-typography",
  "footers",
  "glassmorphism",
  "heroes",
  "landing-page",
  "pricing",
  "slide-deck",
];

describe("catalogue contents", () => {
  test("ships every OpenDesign system, the craft docs and the scaffolds", () => {
    expect(byKind("system")).toHaveLength(OPEN_DESIGN_SYSTEMS + BRAND_COUNT);
    expect(byKind("craft")).toHaveLength(13);
    expect(byKind("scaffold")).toHaveLength(48);
    expect(byKind("template")).toHaveLength(OPEN_DESIGN_TEMPLATES + MARKETPLACE_COUNT);
    expect(index.counts).toEqual({
      system: OPEN_DESIGN_SYSTEMS + BRAND_COUNT,
      skill: byKind("skill").length,
      template: OPEN_DESIGN_TEMPLATES + MARKETPLACE_COUNT,
      craft: 13,
      scaffold: byKind("scaffold").length,
    });
  });

  test("ships every resource in Open CoDesign's templates folder", () => {
    const ids = new Set(index.items.map((item) => `${item.kind}/${item.id}`));
    for (const id of METHOD_SKILLS) expect(ids.has(`skill/${id}`)).toBe(true);
    for (const id of SNIPPETS) expect(ids.has(`scaffold/${id}`)).toBe(true);
    for (const id of ["product-launch-video", "social-reel-video"]) {
      expect(ids.has(`scaffold/${id}`)).toBe(true);
    }
    for (const id of ["android", "ipad", "iphone", "macos-safari", "watch"]) {
      expect(ids.has(`scaffold/${id}-frame`)).toBe(true);
    }
    expect(byKind("system").filter((item) => item.id.startsWith(BRAND_PREFIX))).toHaveLength(
      BRAND_COUNT,
    );
    // Beside the OpenDesign systems of the same name, not instead of them.
    for (const id of ["stripe", "vercel", "linear-app"]) expect(ids.has(`system/${id}`)).toBe(true);
    for (const slug of ["stripe", "vercel", "linear"]) {
      expect(ids.has(`system/brand-${slug}`)).toBe(true);
    }
  });

  test("never shows upstream's product name in a preset", () => {
    for (const item of index.items) {
      const doc = JSON.parse(read(`presets/${item.kind}/${item.id}.json`)) as {
        source?: { repository?: string };
        files: { path: string; content: string }[];
      };
      if (!doc.source?.repository?.endsWith("/open-codesign")) continue;
      expect(`${item.name} ${item.summary}`).not.toMatch(/open.?codesign/iu);
      for (const file of doc.files) {
        // The licence text names its copyright holder, which is not the product name.
        if (file.path === "LICENSE") continue;
        expect(file.content).not.toMatch(/open.?codesign|\bcodesign\./iu);
      }
    }
  });

  test("ships the video resources the bundled runtime plays", () => {
    for (const [kind, id] of [
      ["scaffold", "product-launch-video"],
      ["scaffold", "social-reel-video"],
      ["skill", "motion-video"],
    ]) {
      const item = byKind(kind).find((candidate) => candidate.id === id)!;
      expect(item.summary).not.toContain("does not include");
    }
  });

  test("keeps the ids that shipped before", () => {
    const ids = new Set(index.items.map((item) => `${item.kind}/${item.id}`));
    for (const id of ["claude", "linear-app", "stripe", "vercel", "notion", "shadcn"]) {
      expect(ids.has(`system/${id}`)).toBe(true);
    }
    for (const id of ["design-review", "design-brief", "creative-director", "design-md"]) {
      expect(ids.has(`skill/${id}`)).toBe(true);
    }
    expect(OLD_TEMPLATES).toHaveLength(71);
    for (const id of OLD_TEMPLATES) expect(ids.has(`template/${id}`)).toBe(true);
  });

  test("every item satisfies the RPC schema limits", () => {
    for (const item of index.items) {
      expect(item.id.length).toBeLessThanOrEqual(64);
      expect(item.name.length).toBeGreaterThan(0);
      expect(item.name.length).toBeLessThanOrEqual(200);
      expect(item.summary.length).toBeLessThanOrEqual(2000);
      expect(item.license.length).toBeLessThanOrEqual(40);
      expect(item.category.length).toBeGreaterThan(0);
      expect(item.category.length).toBeLessThanOrEqual(80);
      expect(item.fileCount).toBeGreaterThanOrEqual(1);
      expect(item.fileCount).toBeLessThanOrEqual(2000);
    }
  });

  test("no preset file is oversize, binary or a logo", () => {
    for (const item of index.items) {
      const doc = JSON.parse(read(`presets/${item.kind}/${item.id}.json`)) as {
        files: { path: string; content: string }[];
      };
      expect(doc.files.length).toBe(item.fileCount);
      for (const file of doc.files) {
        expect(file.content.length).toBeLessThanOrEqual(300_000);
        expect(file.path).not.toMatch(BINARY);
        expect(file.path).not.toMatch(/(^|\/)(logo|wordmark)[^/]*\.(svg|png)$/iu);
        expect(file.content).not.toContain("\r\n");
      }
      if (item.entry) expect(doc.files.some((file) => file.path === item.entry)).toBe(true);
    }
  });
});

describe("provenance", () => {
  const groups: [string, Entry[]][] = [
    ["system", provenance.systems],
    ["skill", provenance.skills],
    ["template", provenance.templates],
    ["craft", provenance.craft],
    ["scaffold", provenance.scaffolds],
  ];

  test("names its pinned sources", () => {
    expect(provenance.commit).toMatch(/^[a-f0-9]{40}$/u);
    expect(provenance.sources.map((source) => source.license)).toEqual(["Apache-2.0", "MIT"]);
    for (const source of provenance.sources) expect(source.commit).toMatch(/^[a-f0-9]{40}$/u);
  });

  test("records every preset with a matching digest and size", () => {
    for (const [kind, entries] of groups) {
      const items = byKind(kind);
      expect(entries.map((entry) => entry.id).sort()).toEqual(items.map((item) => item.id).sort());
      for (const entry of entries) {
        const text = readFileSync(path.join(presets, kind, `${entry.id}.json`), "utf8");
        expect(createHash("sha256").update(text).digest("hex")).toBe(entry.sha256);
        expect(Buffer.byteLength(text, "utf8")).toBe(entry.bytes);
        expect(items.find((item) => item.id === entry.id)?.bytes).toBe(entry.bytes);
        expect(["Apache-2.0", "MIT"]).toContain(entry.license);
      }
    }
  });

  test("has no stray preset files outside the index", () => {
    for (const [kind] of groups) {
      // The build leaves a gzipped copy beside each file.
      const sources = readdirSync(path.join(presets, kind)).filter((file) => !file.endsWith(".gz"));
      const onDisk = sources.map((file) =>
        file.replace(/\.json$/u, ""),
      );
      expect(onDisk.sort()).toEqual(
        byKind(kind)
          .map((item) => item.id)
          .sort(),
      );
    }
  });

  test("accounts for every upstream skill and template", () => {
    const openDesignSkills = provenance.skills.filter(
      (entry) => !METHOD_SKILLS.includes(entry.id),
    );
    expect(openDesignSkills.length + provenance.skippedSkills.length).toBe(
      provenance.upstreamCounts.skills,
    );
    const openDesignTemplates = provenance.templates.filter(
      (entry) => !entry.id.startsWith(MARKETPLACE_PREFIX),
    );
    expect(openDesignTemplates.length + provenance.skippedTemplates.length).toBe(
      provenance.upstreamCounts.templates,
    );
    expect(provenance.upstreamCounts.systems).toBe(OPEN_DESIGN_SYSTEMS);
    for (const skipped of provenance.skippedSkills) {
      expect(skipped.reason.length).toBeGreaterThan(10);
    }
    for (const skipped of provenance.skippedTemplates) {
      expect(skipped.reason.length).toBeGreaterThan(10);
    }
  });

  test("bundles only skills with a verified licence", () => {
    const own = new Set(["design-review", "design-brief", "creative-director", "design-md"]);
    for (const skill of provenance.skills) {
      if (own.has(skill.id)) continue;
      expect(skill.files.some((file) => /^LICENSE(\.txt)?$/u.test(file))).toBe(true);
      if (skill.license === "MIT") expect(skill.copyright).toMatch(/Copyright/u);
    }
    const bundled = new Set(provenance.skills.map((skill) => skill.id));
    for (const id of ["hatch-pet", "oil-motion", "web-clone", "stitch-skill", "ui-animation"]) {
      expect(bundled.has(id)).toBe(false);
      expect(provenance.skippedSkills.some((skipped) => skipped.id === id)).toBe(true);
    }
    expect(bundled.has("docx")).toBe(false);
  });
});

describe("notices", () => {
  const notice = read("NOTICE.md");

  test("NOTICE.md credits every source and the commits", () => {
    for (const text of [
      "Apache License",
      "nexu-io/open-design",
      "OpenCoworkAI/open-codesign",
      "VoltAgent/awesome-design-md",
      "bergside/awesome-design-skills",
      "Tom-Opencart/tom-modern-html-style-rule",
      "cloudflare/kumo",
      "Legal questions that remain open",
      ...provenance.sources.map((source) => source.commit),
    ]) {
      expect(notice).toContain(text);
    }
  });

  test("licence files are present and shipped", () => {
    expect(read("LICENSE-open-design")).toContain("Apache License");
    expect(read("LICENSE-open-codesign")).toContain("MIT License");
    const sources = read("LICENSE-open-design-sources");
    for (const holder of ["VoltAgent", "Bergside", "Tom-Opencart", "Cloudflare"]) {
      expect(sources).toContain(holder);
    }
    const files = (JSON.parse(read("package.json")) as { files: string[] }).files;
    for (const file of [
      "presets",
      "LICENSE-open-design",
      "LICENSE-open-codesign",
      "LICENSE-open-design-sources",
      "NOTICE.md",
    ]) {
      expect(files).toContain(file);
    }
  });

  test("third-party systems keep their MIT label", () => {
    const mit = byKind("system")
      .filter((item) => item.license === "MIT" && !item.id.startsWith(BRAND_PREFIX))
      .map((item) => item.id);
    expect(mit.sort()).toEqual(["cloudflare-kumo", "tom-modern"]);
  });
});

describe("marketplace templates", () => {
  const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;
  const MIT_TEXT = "Permission is hereby granted, free of charge";
  const ids = byKind("template")
    .filter((item) => item.id.startsWith(MARKETPLACE_PREFIX))
    .map((item) => item.id);

  interface MarketplaceDoc {
    schema: string;
    id: string;
    kind: string;
    name: string;
    summary: string;
    license: string;
    category: string;
    fileCount: number;
    entry: string;
    creatable: boolean;
    source: { repository: string; commit: string; path: string };
    modification: string;
    notice: string;
    files: { path: string; mediaType: string; content: string }[];
  }
  const load = (id: string) => JSON.parse(read(`presets/template/${id}.json`)) as MarketplaceDoc;

  test("ships all listings and records every one in provenance", () => {
    expect(ids).toHaveLength(MARKETPLACE_COUNT);
    expect(provenance.marketplace.count).toBe(MARKETPLACE_COUNT);
    expect([...provenance.marketplace.ids].sort()).toEqual([...ids].sort());
    expect(provenance.marketplace.skipped).toEqual([]);
    for (const source of provenance.marketplace.sources) {
      expect(source.commit).toMatch(/^[a-f0-9]{40}$/u);
      expect(source.license).toBe("MIT");
    }
    const listed = provenance.marketplace.sources.flatMap((source) => source.listings);
    expect(listed.map((id) => `${MARKETPLACE_PREFIX}${id}`).sort()).toEqual([...ids].sort());
  });

  test.each(ids)("%s is a valid, self-contained, licensed HTML template", (id) => {
    const doc = load(id);
    const item = index.items.find((candidate) => candidate.id === id)!;
    expect(doc.schema).toBe("amble-design-preset/1");
    expect(doc.kind).toBe("template");
    expect(doc.id).toBe(id);
    expect(doc.license).toBe("MIT");
    expect(doc.creatable).toBe(true);
    expect(doc.source.commit).toMatch(/^[a-f0-9]{40}$/u);
    expect(doc.source.repository).toMatch(/^https:\/\/github\.com\//u);
    expect(doc.modification.length).toBeGreaterThan(80);
    expect({ ...item, bytes: undefined }).toEqual({
      id,
      kind: "template",
      name: doc.name,
      summary: doc.summary,
      license: "MIT",
      category: doc.category,
      fileCount: 1,
      entry: doc.entry,
      creatable: true,
      bytes: undefined,
    });

    // One entry file, and it is the HTML document.
    expect(doc.fileCount).toBe(1);
    expect(doc.files).toHaveLength(1);
    expect(doc.entry).toBe("index.html");
    const [file] = doc.files;
    expect(file.path).toBe(doc.entry);
    expect(file.mediaType).toBe("text/html");
    const html = file.content;
    expect(html).not.toContain("\r\n");

    // Size: the design document limit and the get_design_preset RPC limit.
    expect(Buffer.byteLength(html, "utf8")).toBeLessThanOrEqual(MAX_DOCUMENT_BYTES);
    expect(html.length).toBeLessThanOrEqual(300_000);

    // Nothing to fetch to run: no script src, no local stylesheet, no ES module imports.
    expect(html).not.toMatch(/<script\b[^>]*\ssrc\s*=/iu);
    expect(html).not.toMatch(
      /<link\b[^>]*rel\s*=\s*["']?stylesheet[^>]*href\s*=\s*["'](?!https:\/\/fonts\.(?:googleapis|gstatic)\.com\/)/iu,
    );
    expect(html).not.toMatch(/<script\b[^>]*type\s*=\s*["']?module/iu);
    expect(html).not.toMatch(/^\s*import\s[^\n;]*\sfrom\s+["']\.{0,2}\//mu);

    // The upstream MIT notice is in an HTML comment ahead of <html>, and in the preset's notice field.
    const comment = /<!--([\s\S]*?)-->/u.exec(html)?.[1] ?? "";
    expect(comment).toContain(MIT_TEXT);
    expect(comment).toMatch(/Copyright/u);
    expect(html.indexOf("<!--")).toBeLessThan(html.search(/<html\b/iu));
    expect(doc.notice).toContain(MIT_TEXT);
    expect(doc.notice).toMatch(/Copyright/u);

    // Web storage is only referenced after the guard that gives the sandboxed frame a fallback.
    const storage = /\b(?:localStorage|sessionStorage)\b/u;
    const guard = /<script data-lyre="storage-guard">[\s\S]*?<\/script>/u.exec(html);
    const withoutGuard = guard ? html.replace(guard[0], "") : html;
    if (storage.test(withoutGuard)) {
      expect(guard).not.toBeNull();
      expect(guard![0]).toMatch(/try\s*\{/u);
      // Nothing, however early in the document, touches storage before the guard has run.
      expect(storage.test(html.slice(0, guard!.index))).toBe(false);
    }
    // Native dialogs are blocked in the frame, so any page that calls them carries the in-page shim.
    const pageCode = withoutGuard.replace(/<script data-lyre="[^"]+">[\s\S]*?<\/script>/gu, "");
    if (/\b(?:confirm|alert)\s*\(/u.test(pageCode))
      expect(html).toContain('data-lyre="dialog-shim"');
  });

  test("every marketplace file digest matches provenance", () => {
    for (const id of ids) {
      const text = read(`presets/template/${id}.json`);
      const entry = provenance.templates.find((candidate) => candidate.id === id)!;
      expect(entry.sha256).toBe(createHash("sha256").update(text).digest("hex"));
      expect(entry.copyright).toMatch(/Copyright/u);
    }
  });
});
