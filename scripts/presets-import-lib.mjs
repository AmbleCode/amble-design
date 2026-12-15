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
  commit: "8895609c92847365aae88983b121415430072366",
  license: "MIT",
};
export const IMPORTED_AT = "2026-11-02";
/** Everything Open CoDesign ships as agent resources, relative to its checkout. */
export const CODESIGN_TEMPLATES = "apps/desktop/resources/templates";
const NEEDS_FRAME_RUNTIME =
  "Needs a frame runtime (useFrame, Sequence, spring) that this add-on does not include. ";
const CODESIGN_COPYRIGHT = "Copyright (c) 2026 OpenCoworkAI Contributors";
const UNCHANGED =
  "None. File contents are the upstream text with CRLF normalised to LF, stored as JSON strings; binary files and oversize files are omitted.";

/**
 * Upstream's product name never reaches the screen (its licence credit stays in the notices), and
 * sample copy must not claim things about this add-on. Applied in order to Open CoDesign text.
 */
const CODESIGN_RENAMES = [
  ["github.com/OpenCoworkAI/open-codesign", "example.com/your-product"],
  ["@open-codesign · MIT Open Source", "@yourbrand · New release"],
  ["OPEN CODESIGN", "AMBLE DESIGN"],
  ["the Open CoDesign runtime", "the original app's runtime"],
  ["Open CoDesign's default `App.jsx` runtime", "The original app's default `App.jsx` runtime"],
  ["In Open CoDesign, default", "In an `App.jsx` workspace, default"],
  ["Open CoDesign", "Amble Design"],
  ["codesign.local", "amble.local"],
  ["BYOK: any provider", "Works with your tools"],
  ["<span>· MIT license</span>", "<span>· Free to try</span>"],
];

export function renameUpstream(text) {
  return CODESIGN_RENAMES.reduce((out, [from, to]) => out.split(from).join(to), text);
}

/** Method skills written for upstream's own agent tools get this note after their frontmatter. */
const UPSTREAM_TOOLS =
  /\b(?:preview|done|skill|scaffold|gen_image|inspect_workspace)\(|App\.jsx/u;
export const UPSTREAM_TOOLS_NOTE =
  '> Amble Design note: this method was written for an agent with another set of tools. Here, `skill(name)` is get_design_preset with kind "skill" (a `brand:<slug>` reference is kind "system", id `brand-<slug>`), `scaffold()` is get_design_preset with kind "scaffold", and there is no `done()` or `gen_image()`. Store the result with create_design_artifact or update_design_artifact.';
export const FRAME_RUNTIME_NOTE =
  "> Amble Design note: this add-on does not include the frame runtime described here (`VIDEO_CONFIG`, `useFrame`, `interpolate`, `spring`, `Sequence`). Such source does not play here unless it defines them itself.";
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
  video: "Video (needs a frame runtime)",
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
      /\(([^)]*\bMIT\b[^)]*)\)/u.test(origin) || origin.startsWith("https://github.com/");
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

/** Read one Open CoDesign text file, with its product name replaced. */
async function readCodesignText(file) {
  const upstream = normaliseText(await readFile(file, "utf8"));
  const content = renameUpstream(upstream);
  return { content, renamed: content !== upstream };
}

function modificationOf(renamed, note = false) {
  if (!renamed && !note) return UNCHANGED;
  const changes = [
    renamed ? "the upstream product name and sample copy about it were replaced" : null,
    note ? "an Amble Design note was added after the frontmatter" : null,
  ].filter(Boolean);
  return `CRLF normalised to LF; ${changes.join("; ")}. Nothing else is changed.`;
}

/** The directory's entries that end with `suffix`, or none when this checkout lacks it. */
async function listFiles(directory, suffix) {
  try {
    return (await readdir(directory)).filter((name) => name.endsWith(suffix)).sort();
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function importScaffolds(codesign) {
  const root = path.join(codesign, ...CODESIGN_TEMPLATES.split("/"), "scaffolds");
  const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));
  const presets = [];
  const provenance = [];
  for (const id of Object.keys(manifest.scaffolds).sort()) {
    const item = manifest.scaffolds[id];
    const file = path.posix.normalize(item.path);
    const { content, renamed } = await readCodesignText(path.join(root, ...file.split("/")));
    if (content.length > MAX_FILE_CHARS) continue;
    const base = path.posix.basename(file);
    const sourcePath = path.posix.join(CODESIGN_TEMPLATES, "scaffolds", file);
    const video = item.category === "video";
    const summary = String(item.description ?? "");
    presets.push({
      preset: {
        id,
        kind: "scaffold",
        name: titleCase(id),
        // Say up front that the source will not play as it is.
        summary: (video ? `${NEEDS_FRAME_RUNTIME}${summary}` : summary).slice(0, 400),
        license: "MIT",
        category: SCAFFOLD_CATEGORIES[item.category] ?? titleCase(item.category ?? "Scaffold"),
        fileCount: 1,
        entry: base,
        creatable: false,
        files: [{ path: base, mediaType: mediaType(base), content }],
      },
      sourcePath,
      modification: modificationOf(renamed),
    });
    provenance.push({ id, license: "MIT", files: [sourcePath] });
  }
  return { presets, provenance };
}

/** The `// when_to_use:` comment block that opens each JSX design snippet. */
function whenToUse(source) {
  const lines = [];
  for (const line of source.split("\n")) {
    if (!line.startsWith("//")) break;
    lines.push(line.replace(/^\/\/\s*/u, ""));
  }
  return lines.join(" ").replace(/^when_to_use:\s*/u, "").trim();
}

async function importSnippets(codesign) {
  const root = path.join(codesign, ...CODESIGN_TEMPLATES.split("/"), "design-skills");
  const presets = [];
  const provenance = [];
  for (const file of await listFiles(root, ".jsx")) {
    const id = file.slice(0, -4);
    const { content, renamed } = await readCodesignText(path.join(root, file));
    const sourcePath = `${CODESIGN_TEMPLATES}/design-skills/${file}`;
    presets.push({
      preset: {
        id,
        kind: "scaffold",
        name: `${titleCase(id)} snippet`,
        summary: whenToUse(content).slice(0, 400),
        license: "MIT",
        category: "Component snippets",
        fileCount: 1,
        entry: file,
        creatable: false,
        files: [{ path: file, mediaType: mediaType(file), content }],
      },
      sourcePath,
      modification: modificationOf(renamed),
    });
    provenance.push({ id, license: "MIT", files: [sourcePath] });
  }
  return { presets, provenance };
}

/** Put a note between a skill's frontmatter and its body. */
function addNote(markdown, note) {
  const match = /^---\n[\s\S]*?\n---\n/u.exec(markdown);
  const at = match ? match[0].length : 0;
  return `${markdown.slice(0, at)}\n${note}\n${markdown.slice(at)}`;
}

/** Upstream's method skills: one Markdown file each, carried with the repository's MIT licence. */
async function importMethodSkills(codesign) {
  const root = path.join(codesign, ...CODESIGN_TEMPLATES.split("/"), "skills");
  const names = await listFiles(root, ".md");
  const presets = [];
  const provenance = [];
  if (names.length === 0) return { presets, provenance };
  const licence = normaliseText(await readFile(path.join(codesign, "LICENSE"), "utf8"));
  for (const file of names) {
    const id = file.slice(0, -3);
    const read = await readCodesignText(path.join(root, file));
    const notes = [];
    if (UPSTREAM_TOOLS.test(read.content)) notes.push(UPSTREAM_TOOLS_NOTE);
    if (/\buseFrame\b/u.test(read.content)) notes.push(FRAME_RUNTIME_NOTE);
    const content = notes.length ? addNote(read.content, notes.join("\n>\n")) : read.content;
    const meta = frontmatter(read.content);
    const sourcePath = `${CODESIGN_TEMPLATES}/skills/${file}`;
    presets.push({
      preset: {
        id,
        kind: "skill",
        name: meta.top.name ?? id,
        // The upstream description promises playback this add-on cannot do, so say so first.
        summary: `${notes.includes(FRAME_RUNTIME_NOTE) ? NEEDS_FRAME_RUNTIME : ""}${meta.top.description ?? ""}`.slice(0, 2000),
        license: "MIT",
        category: "Design method",
        fileCount: 2,
        entry: "SKILL.md",
        creatable: false,
        files: [
          { path: "LICENSE", mediaType: "text/plain", content: licence },
          { path: "SKILL.md", mediaType: "text/markdown", content },
        ],
      },
      sourcePath,
      modification: `The upstream file is stored as SKILL.md beside upstream's LICENSE. ${modificationOf(read.renamed, notes.length > 0)}`,
    });
    provenance.push({
      id,
      license: "MIT",
      copyright: CODESIGN_COPYRIGHT,
      sourcePath,
      files: ["LICENSE", "SKILL.md"],
    });
  }
  return { presets, provenance };
}

/**
 * Upstream's brand references. They sit beside OpenDesign's systems under `brand-<slug>` ids, so
 * none of those is replaced.
 */
async function importBrandReferences(codesign) {
  const root = path.join(codesign, ...CODESIGN_TEMPLATES.split("/"), "brand-refs");
  const presets = [];
  const provenance = [];
  let manifest;
  try {
    manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return { presets, provenance };
    throw error;
  }
  for (const brand of manifest.brands) {
    const id = `brand-${brand.slug}`;
    const file = path.posix.normalize(brand.path);
    const { content, renamed } = await readCodesignText(path.join(root, ...file.split("/")));
    const meta = frontmatter(content);
    const sourcePath = `${CODESIGN_TEMPLATES}/brand-refs/${file}`;
    presets.push({
      preset: {
        id,
        kind: "system",
        name: `${brand.name} (brand reference)`,
        summary: `${meta.top.description ?? ""} Not affiliated with the brand owner.`.trim(),
        license: "MIT",
        category: "Brand references",
        fileCount: 1,
        entry: "DESIGN.md",
        creatable: false,
        files: [{ path: "DESIGN.md", mediaType: "text/markdown", content }],
      },
      sourcePath,
      modification: modificationOf(renamed),
    });
    provenance.push({
      id,
      license: "MIT",
      copyright: CODESIGN_COPYRIGHT,
      upstreamOrigin: "https://github.com/VoltAgent/awesome-design-md",
      derivation:
        "Open CoDesign brand reference; its footer says the tokens come from public brand materials and the structure from VoltAgent/awesome-design-md (MIT)",
      sourcePath,
      files: ["DESIGN.md"],
    });
  }
  return { presets, provenance };
}

/** Every resource under upstream's templates folder, grouped by the preset kind it becomes. */
export async function importCodesign(codesign) {
  const scaffolds = await importScaffolds(codesign);
  const snippets = await importSnippets(codesign);
  return {
    system: await importBrandReferences(codesign),
    skill: await importMethodSkills(codesign),
    scaffold: {
      presets: [...scaffolds.presets, ...snippets.presets],
      provenance: [...scaffolds.provenance, ...snippets.provenance],
    },
  };
}

/** The exact bytes of one preset file. */
export function presetText({ preset, sourcePath, modification = UNCHANGED }, origin) {
  const body = {
    schema: "amble-design-preset/1",
    ...summaryOf(preset),
    source: { repository: origin.repository, commit: origin.commit, path: sourcePath },
    modification,
    files: preset.files,
  };
  return `${JSON.stringify(body, null, 2)}\n`;
}

/** The index entry's fields, without the size. */
export function presetIndexFields(preset) {
  return summaryOf(preset);
}

export const NOT_IMPORTED = [
  {
    path: `open-codesign ${CODESIGN_TEMPLATES}/README.md`,
    reason:
      "upstream maintainer notes about its own app-data folder and upgrade journal, not a resource agents load",
  },
  {
    path: `open-codesign ${CODESIGN_TEMPLATES}/{scaffolds,brand-refs}/manifest.json`,
    reason: "catalogue metadata; its names, categories and descriptions are read into the presets",
  },
];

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
      assertPinned(codesign, OPEN_CODESIGN.commit, [CODESIGN_TEMPLATES, "LICENSE"]);
    }
  }
  const systems = await importSystems(source);
  const craft = await importCraft(source);
  const skills = await importSkills(source);
  const templates = await importTemplates(source);
  const none = { presets: [], provenance: [] };
  const extra = codesign
    ? await importCodesign(codesign)
    : { system: none, skill: none, scaffold: none };
  const scaffolds = extra.scaffold;

  const byId = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const merge = (...groups) => ({
    presets: groups
      .flatMap(([group, origin]) => group.presets.map((entry) => ({ ...entry, origin })))
      .sort((a, b) => byId(a.preset.id, b.preset.id)),
    provenance: groups
      .flatMap(([group]) => group.provenance)
      .sort((a, b) => byId(a.id, b.id)),
  });
  const groups = [
    ["system", merge([systems, OPEN_DESIGN], [extra.system, OPEN_CODESIGN])],
    ["skill", merge([skills, OPEN_DESIGN], [extra.skill, OPEN_CODESIGN])],
    ["template", merge([templates, OPEN_DESIGN])],
    ["craft", merge([craft, OPEN_DESIGN])],
    ["scaffold", merge([scaffolds, OPEN_CODESIGN])],
  ];

  for (const [kind] of groups) await rm(path.join(out, kind), { recursive: true, force: true });
  await mkdir(out, { recursive: true });

  const items = [];
  const digest = new Map();
  for (const [kind, group] of groups) {
    if (group.presets.length === 0) continue;
    await mkdir(path.join(out, kind), { recursive: true });
    for (const entry of group.presets) {
      const { preset } = entry;
      const text = presetText(entry, entry.origin);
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
        catalogue: ["scaffolds", "frames", "design-skills", "skills", "brand-refs"].map(
          (name) => `${CODESIGN_TEMPLATES}/${name}`,
        ),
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
    systems: withDigest("system", groups.find(([name]) => name === "system")[1].provenance),
    skills: withDigest("skill", groups.find(([name]) => name === "skill")[1].provenance),
    templates: withDigest("template", groups.find(([name]) => name === "template")[1].provenance),
    craft: withDigest("craft", groups.find(([name]) => name === "craft")[1].provenance),
    scaffolds: withDigest("scaffold", groups.find(([name]) => name === "scaffold")[1].provenance),
    notImported: NOT_IMPORTED,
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
