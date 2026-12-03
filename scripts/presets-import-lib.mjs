// Import engine for the bundled Amble Design presets. Pure functions plus one `runImport` entry
// point, so the CLI (import-open-design-presets.mjs) and the tests share the same code.
//
// Output layout (see NOTICE.md and presets/provenance.json):
//   presets/index.json                metadata only, one entry per preset
//   presets/<kind>/<id>.json          one preset with every file's content
//   presets/provenance.json           what was imported, skipped, and why
//   LICENSE-open-design               Apache-2.0 text copied from OpenDesign
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

export const OPEN_DESIGN = {
  name: "OpenDesign",
  repository: "https://github.com/nexu-io/open-design",
  commit: "12d970eacc8971150e3c76470d2a9afe16dc2ed1",
  license: "Apache-2.0",
};
export const OPEN_CODESIGN = {
  name: "Open CoDesign",
  repository: "https://github.com/OpenCoworkAI/open-codesign",
  commit: "5daa34e6c07103f45a40201a4ffefb5c3855562b",
  license: "MIT",
};
export const IMPORTED_AT = "2026-11-02";
/** A template directory is kept when its text files total at most this many bytes. */
export const TEMPLATE_TEXT_CAP_BYTES = 150 * 1024;
/** Longest file the RPC schema (shared/actions/presets.ts) can return. */
export const MAX_FILE_CHARS = 300_000;
export const BINARY = /\.(png|jpe?g|gif|webp|avif|ico|mp4|webm|mp3|wav|woff2?|ttf|otf|zip|pdf)$/iu;

/** First-party source skills that Amble has shipped since 0.1. Ids must stay stable. */
export const OWN_SKILLS = ["design-review", "design-brief", "creative-director", "design-md"];

/**
 * Skills that carry a compatible licence but need something Amble Design cannot provide: an
 * external binary, a hosted service, an image-generation tool or a run-time download.
 */
export const SKILL_REQUIRES_EXTERNAL = {
  "hatch-pet": "needs Python scripts and an image-generation service",
  "oil-motion": "needs Python, FFmpeg and Pillow",
  "ui-animation": "its measurement scripts need FFmpeg, OpenCV and a Python environment",
  "web-clone": "drives a local Chrome/Edge/Chromium and downloads pages with curl",
  "stitch-skill": "built around the Google Stitch hosted service and its MCP server",
  "imagegen-frontend-mobile": "requires an image-generation tool",
  "imagegen-frontend-web": "requires an image-generation tool",
  "web-design-guidelines": "fetches its rules from raw.githubusercontent.com at run time",
  "writing-guidelines": "fetches its rules from raw.githubusercontent.com at run time",
};
const SKILL_LICENSE_UNUSABLE = {
  "motion-lab":
    "licence file names no copyright holder (it only cites an upstream README), so the MIT notice cannot be carried faithfully",
};

const SCAFFOLD_CATEGORIES = {
  "device-frame": "Device frames",
  browser: "Browser chrome",
  "dev-mockup": "Dev mockups",
  "app-shell": "App shells",
  "ui-primitive": "UI primitives",
  background: "Backgrounds",
  surface: "Surfaces",
  deck: "Decks",
  report: "Reports",
  "design-system": "Design systems",
  landing: "Landing",
};

export function mediaType(file) {
  if (file.endsWith(".md")) return "text/markdown";
  if (file.endsWith(".css")) return "text/css";
  if (file.endsWith(".html")) return "text/html";
  if (file.endsWith(".js") || file.endsWith(".mjs")) return "text/javascript";
  if (file.endsWith(".jsx")) return "text/jsx";
  if (file.endsWith(".json")) return "application/json";
  if (file.endsWith(".svg")) return "image/svg+xml";
  return "text/plain";
}

/** Upstream git blobs use LF; a Windows checkout may have CRLF. Normalise so output is portable. */
export function normaliseText(text) {
  return text.replace(/\r\n/gu, "\n");
}

export async function walk(root, relative = "") {
  const entries = await readdir(path.join(root, relative), { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const next = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...(await walk(root, next)));
    else if (entry.isFile()) files.push(next);
  }
  return files.sort();
}

async function textBytes(root, relativePaths) {
  let size = 0;
  for (const relative of relativePaths) {
    if (BINARY.test(relative)) continue;
    size += (await stat(path.join(root, relative))).size;
  }
  return size;
}

/** Top-level scalars plus the indented children of `od:` (mode, scenario, category, ...). */
export function frontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/u.exec(text);
  if (!match) return { top: {}, od: {} };
  const lines = match[1].split(/\r?\n/u);
  const top = {};
  const od = {};
  let section = "";
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const topLevel = /^([A-Za-z][\w-]*):\s*(.*)$/u.exec(line);
    const child = section === "od" ? /^ {2}([A-Za-z][\w-]*):\s*(.*)$/u.exec(line) : null;
    const kv = child ?? topLevel;
    if (!kv) continue;
    const target = child ? od : top;
    if (!child) section = kv[1];
    const raw = kv[2].trim();
    if (raw === "|" || raw === ">" || raw === "|-" || raw === ">-") {
      const block = [];
      for (let next = index + 1; next < lines.length; next += 1) {
        const body = lines[next];
        if (body.trim() === "") {
          block.push("");
          continue;
        }
        if (!/^\s+/u.test(body)) break;
        block.push(body.trim());
        index = next;
      }
      target[kv[1]] = block.join(" ").replace(/\s+/gu, " ").trim();
    } else {
      target[kv[1]] = raw.replace(/^["']|["']$/gu, "");
    }
  }
  return { top, od };
}

const CATEGORY_LABELS = {
  hr: "HR",
  ai: "AI",
  operation: "Operations",
  "live-artifacts": "Live artifacts",
  "design-systems": "Design system",
  "design-engineering": "Design engineering",
};

/** Display label for a frontmatter scenario, mode or category value. */
export function categoryLabel(value) {
  const key = String(value).trim().toLowerCase();
  return CATEGORY_LABELS[key] ?? titleCase(key);
}

export function titleCase(value) {
  const text = String(value).replace(/[-_]+/gu, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function referencesLocalAsset(html) {
  for (const match of html.matchAll(/(?:src|href)\s*=\s*["']([^"']+)["']/giu)) {
    const value = match[1].trim();
    if (/^(#|https?:|data:|mailto:|\/\/)/iu.test(value)) continue;
    if (/\.(css|js|png|jpe?g|gif|svg|webp|woff2?|ttf|otf|mp4|webm|mp3)(\?|$)/iu.test(value)) {
      return true;
    }
  }
  return /url\(\s*['"]?(?!data:|https?:|#)/iu.test(html);
}

/** Recognise the licence of a skill or template's own LICENSE file. */
export function detectLicense(text) {
  const holder = /^\s*Copyright\s*(?:\(c\)|©)?\s*[^\n]*$/imu.exec(text)?.[0]?.trim() ?? null;
  if (/Apache License/iu.test(text) && /Version 2\.0/iu.test(text)) {
    return { license: "Apache-2.0", holder: null };
  }
  if (/Permission is hereby granted, free of charge/iu.test(text)) {
    return { license: "MIT", holder: holder && /\d{4}/u.test(holder) ? holder : null };
  }
  return { license: null, holder };
}

async function readPreset(root, relativePaths) {
  const files = [];
  const droppedBinary = [];
  const droppedOversize = [];
  for (const relative of relativePaths) {
    if (BINARY.test(relative)) {
      droppedBinary.push(relative);
      continue;
    }
    const content = normaliseText(await readFile(path.join(root, relative), "utf8"));
    if (content.length > MAX_FILE_CHARS) {
      droppedOversize.push({ path: relative, chars: content.length });
      continue;
    }
    files.push({ path: relative, mediaType: mediaType(relative), content });
  }
  return { files, droppedBinary, droppedOversize };
}

function summaryOf(preset) {
  const { id, kind, name, summary, license, fileCount, entry, creatable, category } = preset;
  return { id, kind, name, summary, license, category, fileCount, entry, creatable };
}

function firstParagraph(markdown) {
  const body = markdown.replace(/^---[\s\S]*?\n---\n?/u, "");
  const blocks = body.split(/\n\s*\n/u).map((block) => block.trim());
  const paragraph = blocks.find(
    (block) => block && !block.startsWith("#") && !block.startsWith("```"),
  );
  return (paragraph ?? "").replace(/\s+/gu, " ").slice(0, 400);
}

function headingOf(markdown, fallback) {
  const heading = /^#\s+(.+)$/mu.exec(markdown);
  return heading ? heading[1].trim().slice(0, 200) : fallback;
}

async function importSystems(source) {
  const root = path.join(source, "design-systems");
  const presets = [];
  const provenance = [];
  const ids = (await readdir(root, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("_"))
    .map((entry) => entry.name)
    .sort();
  for (const id of ids) {
    const dir = path.join(root, id);
    const manifest = JSON.parse(await readFile(path.join(dir, "manifest.json"), "utf8"));
    const paths = await walk(dir);
    const read = await readPreset(dir, paths);
    const origin = manifest.source?.origin ?? "";
    const thirdParty =
      /\(([^)]*\bMIT\b[^)]*)\)/u.test(origin) || /^https:\/\/github\.com\//u.test(origin);
    const design = read.files.find((file) => file.path === "DESIGN.md")?.content ?? "";
    const preset = {
      id,
      kind: "system",
      name: manifest.name ?? headingOf(design, id),
      summary: manifest.description ?? "",
      license: thirdParty ? "MIT" : "Apache-2.0",
      category:
        manifest.category ?? /^>\s*Category:\s*(.+)$/mu.exec(design)?.[1]?.trim() ?? "Other",
      fileCount: read.files.length,
      entry: paths.includes("system/kit.html") ? "system/kit.html" : "DESIGN.md",
      creatable: false,
      files: read.files,
    };
    presets.push({ preset, sourcePath: `design-systems/${id}` });
    provenance.push({
      id,
      license: preset.license,
      upstreamOrigin: origin || null,
      derivation: thirdParty
        ? "third-party package named in the manifest origin"
        : "OpenDesign curated fixture; upstream does not record whether it derives from awesome-design-md or awesome-design-skills",
      files: read.files.map((file) => file.path),
      droppedBinary: read.droppedBinary,
      droppedOversize: read.droppedOversize,
    });
  }
  return { presets, provenance };
}

async function importCraft(source) {
  const root = path.join(source, "craft");
  const presets = [];
  const provenance = [];
  for (const name of (await readdir(root)).filter((entry) => entry.endsWith(".md")).sort()) {
    const text = normaliseText(await readFile(path.join(root, name), "utf8"));
    const id = name.replace(/\.md$/u, "").toLowerCase().replace(/_/gu, "-");
    const heading = headingOf(text, id);
    presets.push({
      preset: {
        id,
        kind: "craft",
        name: id === "readme" ? "Craft index" : heading,
        summary: firstParagraph(text),
        license: "Apache-2.0",
        category: "Craft",
        fileCount: 1,
        entry: name,
        creatable: false,
        files: [{ path: name, mediaType: "text/markdown", content: text }],
      },
      sourcePath: `craft/${name}`,
    });
    provenance.push({ id, license: "Apache-2.0", files: [name] });
  }
  return { presets, provenance };
}

async function importSkills(source) {
  const root = path.join(source, "skills");
  const presets = [];
  const provenance = [];
  const skipped = [];
  const ids = (await readdir(root, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const id of ids) {
    const dir = path.join(root, id);
    const paths = await walk(dir);
    const licensePath = paths.find((file) => /^LICENSE(\.txt)?$/u.test(file));
    const own = OWN_SKILLS.includes(id);
    let license = own ? "Apache-2.0" : null;
    let holder = null;
    let reason = null;
    if (!paths.includes("SKILL.md")) reason = "no SKILL.md";
    else if (!own && !licensePath) {
      reason =
        "no LICENSE file; upstream calls the directory Apache-2.0 but does not say who wrote this skill, so its licence cannot be verified";
    } else if (!own) {
      const detected = detectLicense(await readFile(path.join(dir, licensePath), "utf8"));
      license = detected.license;
      holder = detected.holder;
      if (!license) reason = "LICENSE file is not recognisably MIT or Apache-2.0";
      else if (SKILL_LICENSE_UNUSABLE[id]) reason = SKILL_LICENSE_UNUSABLE[id];
      else if (license === "MIT" && !holder) reason = "MIT licence names no copyright holder";
      else if (SKILL_REQUIRES_EXTERNAL[id]) reason = SKILL_REQUIRES_EXTERNAL[id];
    }
    if (reason) {
      skipped.push({ id, license, reason });
      continue;
    }
    const read = await readPreset(dir, paths);
    const meta = frontmatter(read.files.find((file) => file.path === "SKILL.md").content);
    presets.push({
      preset: {
        id,
        kind: "skill",
        name: meta.top.name ?? id,
        summary: (meta.top.description ?? "").slice(0, 2000),
        license,
        category: categoryLabel(meta.od.category ?? meta.od.mode ?? "Design skill"),
        fileCount: read.files.length,
        entry: "SKILL.md",
        creatable: false,
        files: read.files,
      },
      sourcePath: `skills/${id}`,
    });
    provenance.push({
      id,
      license,
      ...(holder ? { copyright: holder } : {}),
      files: read.files.map((file) => file.path),
      droppedBinary: read.droppedBinary,
    });
  }
  return { presets, provenance, skipped };
}

async function importTemplates(source) {
  const root = path.join(source, "design-templates");
  const presets = [];
  const provenance = [];
  const skipped = [];
  const ids = (await readdir(root, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const id of ids) {
    const dir = path.join(root, id);
    const paths = await walk(dir);
    const bytes = await textBytes(dir, paths);
    if (bytes > TEMPLATE_TEXT_CAP_BYTES) {
      skipped.push({ id, bytes, reason: "text files exceed the size cap" });
      continue;
    }
    const read = await readPreset(dir, paths);
    if (read.droppedOversize.length > 0) {
      skipped.push({
        id,
        bytes,
        reason: `contains a file over ${MAX_FILE_CHARS} characters: ${read.droppedOversize.map((f) => f.path).join(", ")}`,
      });
      continue;
    }
    const skillFile = read.files.find((file) => file.path === "SKILL.md");
    const meta = skillFile ? frontmatter(skillFile.content) : { top: {}, od: {} };
    const licenseFile = read.files.find((file) => file.path === "LICENSE");
    const copyright = licenseFile
      ? (/Copyright[^\n]*/iu.exec(licenseFile.content)?.[0] ?? null)
      : null;
    let entryPath = null;
    if (paths.includes("example.html")) entryPath = "example.html";
    else if (paths.includes("assets/template.html")) entryPath = "assets/template.html";
    const entryHtml = read.files.find((file) => file.path === entryPath)?.content ?? "";
    const scenario = meta.od.scenario ?? meta.od.mode;
    const preset = {
      id,
      kind: "template",
      name: meta.top.name ?? id,
      summary: (meta.top.description ?? "").slice(0, 400),
      license: licenseFile ? "MIT" : "Apache-2.0",
      category: scenario ? categoryLabel(scenario) : "General",
      fileCount: read.files.length,
      entry: entryPath,
      creatable: Boolean(entryPath) && entryHtml.length > 0 && !referencesLocalAsset(entryHtml),
      files: read.files,
    };
    presets.push({ preset, sourcePath: `design-templates/${id}` });
    provenance.push({
      id,
      license: preset.license,
      ...(copyright ? { copyright } : {}),
      files: read.files.map((file) => file.path),
      droppedBinary: read.droppedBinary,
    });
  }
  return { presets, provenance, skipped };
}

async function importScaffolds(codesign) {
  const root = path.join(codesign, "apps", "desktop", "resources", "templates", "scaffolds");
  const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));
  const presets = [];
  const provenance = [];
  for (const id of Object.keys(manifest.scaffolds).sort()) {
    const item = manifest.scaffolds[id];
    const file = path.posix.normalize(item.path);
    const absolute = path.join(root, ...file.split("/"));
    const content = normaliseText(await readFile(absolute, "utf8"));
    if (content.length > MAX_FILE_CHARS) continue;
    const base = path.posix.basename(file);
    const sourcePath = path.posix.join("apps/desktop/resources/templates/scaffolds", file);
    presets.push({
      preset: {
        id,
        kind: "scaffold",
        name: titleCase(id),
        summary: String(item.description ?? "").slice(0, 400),
        license: "MIT",
        category: SCAFFOLD_CATEGORIES[item.category] ?? titleCase(item.category ?? "Scaffold"),
        fileCount: 1,
        entry: base,
        creatable: false,
        files: [{ path: base, mediaType: mediaType(base), content }],
      },
      sourcePath,
    });
    provenance.push({ id, license: "MIT", files: [sourcePath] });
  }
  return { presets, provenance };
}

function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

/** Throw when the checkout's catalogue differs from the pinned commit. */
export function assertPinned(checkout, commit, paths) {
  try {
    execFileSync("git", ["-C", checkout, "cat-file", "-e", `${commit}^{commit}`], {
      stdio: "ignore",
    });
  } catch {
    throw new Error(
      `${checkout} does not contain pinned commit ${commit}; pass --allow-drift to skip.`,
    );
  }
  try {
    execFileSync("git", ["-C", checkout, "diff", "--quiet", commit, "--", ...paths], {
      stdio: "ignore",
    });
  } catch {
    throw new Error(`${checkout} differs from pinned commit ${commit} in ${paths.join(", ")}.`);
  }
}

/**
 * Build every preset in memory, then write presets/ under `out`. Deterministic: same trees in,
 * same bytes out. `codesign` is optional (scaffolds are skipped without it).
 */
export async function runImport({
  source,
  codesign = null,
  out,
  licenseOut = null,
  verifyPins = false,
}) {
  if (verifyPins) {
    assertPinned(source, OPEN_DESIGN.commit, [
      "design-systems",
      "design-templates",
      "skills",
      "craft",
      "LICENSE",
    ]);
    if (codesign) {
      assertPinned(codesign, OPEN_CODESIGN.commit, [
        "apps/desktop/resources/templates/scaffolds",
        "LICENSE",
      ]);
    }
  }
  const systems = await importSystems(source);
  const craft = await importCraft(source);
  const skills = await importSkills(source);
  const templates = await importTemplates(source);
  const scaffolds = codesign ? await importScaffolds(codesign) : { presets: [], provenance: [] };

  const groups = [
    ["system", systems, OPEN_DESIGN],
    ["skill", skills, OPEN_DESIGN],
    ["template", templates, OPEN_DESIGN],
    ["craft", craft, OPEN_DESIGN],
    ["scaffold", scaffolds, OPEN_CODESIGN],
  ];

  for (const [kind] of groups) await rm(path.join(out, kind), { recursive: true, force: true });
  await mkdir(out, { recursive: true });

  const items = [];
  const digest = new Map();
  for (const [kind, group, origin] of groups) {
    if (group.presets.length === 0) continue;
    await mkdir(path.join(out, kind), { recursive: true });
    for (const { preset, sourcePath } of group.presets) {
      const body = JSON.stringify({
        schema: "amble-design-preset/1",
        ...summaryOf(preset),
        source: { repository: origin.repository, commit: origin.commit, path: sourcePath },
        modification:
          "None. File contents are the upstream text with CRLF normalised to LF, stored as JSON strings; binary files and oversize files are omitted.",
        files: preset.files,
      });
      const text = `${body}\n`;
      await writeFile(path.join(out, kind, `${preset.id}.json`), text, "utf8");
      digest.set(`${kind}/${preset.id}`, {
        sha256: sha256(text),
        bytes: Buffer.byteLength(text, "utf8"),
      });
      items.push({ ...summaryOf(preset), bytes: Buffer.byteLength(text, "utf8") });
    }
  }

  const categories = {};
  for (const item of items) {
    const bucket = (categories[item.kind] ??= {});
    bucket[item.category] = (bucket[item.category] ?? 0) + 1;
  }
  const counts = Object.fromEntries(groups.map(([kind, group]) => [kind, group.presets.length]));
  await writeFile(
    path.join(out, "index.json"),
    `${JSON.stringify({ schema: "amble-design-preset-index/1", counts, categories, items }, null, 1)}\n`,
    "utf8",
  );

  const withDigest = (kind, entries) =>
    entries.map((entry) => ({ ...entry, ...digest.get(`${kind}/${entry.id}`) }));
  const provenance = {
    // Legacy keys kept so older readers of this file still work.
    source: OPEN_DESIGN.repository,
    commit: OPEN_DESIGN.commit,
    license: OPEN_DESIGN.license,
    importedAt: IMPORTED_AT,
    upstreamNoticeFile: null,
    templateSizeCapBytes: TEMPLATE_TEXT_CAP_BYTES,
    skippedTemplates: templates.skipped,
    note: "Text files are copied from the pinned upstream commit with CRLF normalised to LF. Binary assets, oversize files and skipped presets are omitted. The wrapper JSON, importer and Amble code around the content are original Amble work.",
    sources: [
      {
        ...OPEN_DESIGN,
        importedAt: IMPORTED_AT,
        catalogue: ["design-systems", "skills", "design-templates", "craft"],
      },
      {
        ...OPEN_CODESIGN,
        importedAt: IMPORTED_AT,
        catalogue: ["apps/desktop/resources/templates/scaffolds"],
      },
    ],
    policy: {
      templateTextCapBytes: TEMPLATE_TEXT_CAP_BYTES,
      maxFileChars: MAX_FILE_CHARS,
      binaryExtensions: BINARY.source,
      lineEndings: "LF",
      ownSkills: OWN_SKILLS,
      skillRule:
        "A skill is bundled only when it is one of ownSkills, or has its own LICENSE that is MIT (with a named copyright holder) or Apache-2.0, and needs no external binary, hosted service or run-time download.",
    },
    counts,
    upstreamCounts: {
      systems: systems.presets.length,
      skills: skills.presets.length + skills.skipped.length,
      templates: templates.presets.length + templates.skipped.length,
      craft: craft.presets.length,
      scaffolds: scaffolds.presets.length,
    },
    skippedSkills: skills.skipped,
    systems: withDigest("system", systems.provenance),
    skills: withDigest("skill", skills.provenance),
    templates: withDigest("template", templates.provenance),
    craft: withDigest("craft", craft.provenance),
    scaffolds: withDigest("scaffold", scaffolds.provenance),
    notImported: [
      {
        path: "open-codesign apps/desktop/resources/templates/{skills,brand-refs,design-skills}",
        reason:
          "method skills, brand references and JSX snippets are outside the scaffold and device-frame scope",
      },
    ],
  };
  await writeFile(
    path.join(out, "provenance.json"),
    `${JSON.stringify(provenance, null, 1)}\n`,
    "utf8",
  );
  if (licenseOut) {
    await copyFile(path.join(source, "LICENSE"), licenseOut);
  }
  return {
    counts,
    skippedTemplates: templates.skipped.length,
    skippedSkills: skills.skipped.length,
    bytes: [...digest.values()].reduce((sum, item) => sum + item.bytes, 0),
  };
}
