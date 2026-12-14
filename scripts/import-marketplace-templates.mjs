// Import the Amble Marketplace templates into the bundled preset catalogue.
//
//   node scripts/import-marketplace-templates.mjs --source <reviewed-bundle> [--check]
//   node scripts/import-marketplace-templates.mjs --source presets/template   # self-check
//
// The `marketplace-*` templates originate in the Amble Marketplace catalogue
// (`apps/marketing/public/marketplace/catalog-v4.json`, private marketing data) and were converted
// by the reviewed Amble recipe pipeline: each listing becomes one self-contained HTML document with
// its local assets inlined, CDN script tags removed, the upstream MIT notice kept in a leading HTML
// comment, and small sandbox shims added. That conversion needs the private catalogue and the
// network and is not part of this public tree.
//
// What this script does here is the reproducible half: take the reviewed bundle of preset documents
// (one `marketplace-<id>.json` per listing), verify every marketplace contract from
// `server/presets/catalogue.test.ts`, copy the exact bytes into `presets/template/`, and re-derive
// provenance and the index with `presets-stamp-lib.mjs`. No document content is generated or edited
// here, and nothing is downloaded.
import { copyFile, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PRESET_SCHEMA, stampPresets } from "./presets-stamp-lib.mjs";

const presetsDir = fileURLToPath(new URL("../presets", import.meta.url));
const templateDir = path.join(presetsDir, "template");
const MAX_HTML_CHARS = 300_000;
const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;
const MIT_TEXT = "Permission is hereby granted, free of charge";
const ID = /^marketplace-[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const COMMIT = /^[a-f0-9]{40}$/u;

function option(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const source = option("--source");
const check = process.argv.includes("--check");
if (!source) {
  console.error("Pass --source <directory with marketplace-<id>.json files>.");
  process.exit(2);
}

const files = (await readdir(source))
  .filter((file) => file.startsWith("marketplace-") && file.endsWith(".json"))
  .sort();
if (files.length === 0) {
  console.error(`No marketplace-<id>.json files in ${source}.`);
  process.exit(2);
}

const problems = [];
const docs = [];
for (const file of files) {
  const text = await readFile(path.join(source, file), "utf8");
  let doc;
  try {
    doc = JSON.parse(text);
  } catch (error) {
    problems.push(`${file}: not JSON (${error instanceof Error ? error.message : String(error)})`);
    continue;
  }
  const id = file.slice(0, -5);
  const at = `${file}`;
  if (!ID.test(id)) problems.push(`${at}: id must match marketplace-<slug>`);
  if (doc.schema !== PRESET_SCHEMA) problems.push(`${at}: schema must be ${PRESET_SCHEMA}`);
  if (doc.kind !== "template") problems.push(`${at}: kind must be template`);
  if (doc.id !== id) problems.push(`${at}: id must equal the file name`);
  if (doc.license !== "MIT") problems.push(`${at}: license must be MIT`);
  if (doc.fileCount !== 1) problems.push(`${at}: fileCount must be 1`);
  if (doc.entry !== "index.html") problems.push(`${at}: entry must be index.html`);
  if (!Array.isArray(doc.files) || doc.files.length !== 1) {
    problems.push(`${at}: exactly one file`);
  } else {
    const [entry] = doc.files;
    if (entry.path !== "index.html") problems.push(`${at}: the file must be index.html`);
    if (entry.mediaType !== "text/html") problems.push(`${at}: mediaType must be text/html`);
    const html = entry.content;
    if (typeof html !== "string") {
      problems.push(`${at}: content must be a string`);
    } else {
      if (html.length > MAX_HTML_CHARS)
        problems.push(`${at}: ${html.length} chars exceeds ${MAX_HTML_CHARS}`);
      if (Buffer.byteLength(html, "utf8") > MAX_DOCUMENT_BYTES)
        problems.push(`${at}: document exceeds ${MAX_DOCUMENT_BYTES} bytes`);
      if (html.includes("\r\n")) problems.push(`${at}: content must use LF`);
      const comment = /<!--([\s\S]*?)-->/u.exec(html)?.[1] ?? "";
      if (!comment.includes(MIT_TEXT))
        problems.push(`${at}: leading HTML comment must carry the MIT notice`);
      if (!/<html\b/iu.test(html)) problems.push(`${at}: content must be an HTML document`);
    }
  }
  if (typeof doc.notice !== "string" || !doc.notice.includes(MIT_TEXT))
    problems.push(`${at}: notice must carry the MIT text`);
  if (typeof doc.modification !== "string" || doc.modification.length <= 80)
    problems.push(`${at}: modification must explain the adapter`);
  if (!doc.source || !COMMIT.test(doc.source.commit ?? ""))
    problems.push(`${at}: source.commit must be a 40-character sha`);
  if (
    typeof doc.source?.repository !== "string" ||
    !doc.source.repository.startsWith("https://github.com/")
  ) {
    problems.push(`${at}: source.repository must be a GitHub URL`);
  }
  docs.push({ id, text, file });
}

if (problems.length > 0) {
  console.error(`MARKETPLACE_IMPORT_INVALID:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}

let copied = 0;
for (const { id, text, file } of docs) {
  const destination = path.join(templateDir, `${id}.json`);
  let current = null;
  try {
    current = await readFile(destination, "utf8");
  } catch {
    current = null;
  }
  if (current === text) continue;
  if (check) {
    problems.push(
      `${file}: ${current === null ? "not present in presets/template" : "differs from the bundle"}`,
    );
    continue;
  }
  await copyFile(path.join(source, file), destination);
  copied++;
}

if (problems.length > 0) {
  console.error(`MARKETPLACE_IMPORT_STALE:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}

let stamp;
try {
  stamp = await stampPresets({ presetsDir, check, write: !check });
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

console.log(
  JSON.stringify({
    mode: check ? "check" : "import",
    bundle: files.length,
    copied,
    digests: stamp.changes.length,
    counts: stamp.counts,
  }),
);
if (check && stamp.stale) {
  console.error("PRESET_PROVENANCE_STALE: run node scripts/stamp-preset-provenance.mjs");
  process.exit(1);
}
