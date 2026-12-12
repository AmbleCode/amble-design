// Deterministic provenance for the bundled Amble Design presets.
//
// The preset wrappers are the reviewed artifacts. Their digests, sizes and index counters must be
// derived from those exact bytes every time the catalogue changes, never typed by hand. This module
// is the one place that derives them, so `scripts/stamp-preset-provenance.mjs`,
// `scripts/import-marketplace-templates.mjs` and the catalogue test all agree.
//
// What it rewrites: `sha256`, `bytes` and `index.counts`. Everything else in index.json and
// provenance.json (sources, skipped items, licences, copyright lines, marketplace source list) is
// data owned by the importers and is preserved. A file that is present but has no index or
// provenance entry is an import error, not something this step can invent metadata for.
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const PRESET_SCHEMA = "amble-design-preset/1";
export const PRESET_KINDS = ["system", "skill", "template", "craft", "scaffold"];
export const PROVENANCE_KEYS = {
  system: "systems",
  skill: "skills",
  template: "templates",
  craft: "craft",
  scaffold: "scaffolds",
};
/** Metadata the preset document and its index item must agree on. */
const SHARED_FIELDS = ["name", "summary", "license", "category", "fileCount", "entry", "creatable"];

const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const sorted = (list) => [...list].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/**
 * Serialize provenance the way the file is kept: two-space JSON, one newline, and short primitive
 * arrays on one line (the catalogue review keeps `files`, `ownSkills` and similar lists inline).
 * A value on one line only when the whole line fits 100 characters, which is how the file was
 * formatted; file lists that do not fit stay one entry per line.
 */
export function formatProvenance(value) {
  return `${serialize(value, 0, "")}\n`;
}

const PRINT_WIDTH = 100;

function serialize(value, indent, keyPrefix) {
  const pad = " ".repeat(indent);
  if (Array.isArray(value)) {
    const inline = `[${value.map((item) => JSON.stringify(item)).join(", ")}]`;
    const primitive = value.every((item) => item === null || typeof item !== "object");
    if (primitive && pad.length + keyPrefix.length + inline.length <= PRINT_WIDTH) return inline;
    const items = value.map((item) => `${pad}  ${serialize(item, indent + 2, "")}`);
    return `[\n${items.join(",\n")}\n${pad}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value);
    if (entries.length === 0) return "{}";
    const lines = entries.map(([key, item]) => {
      const prefix = `${JSON.stringify(key)}: `;
      return `${pad}  ${prefix}${serialize(item, indent + 2, prefix)}`;
    });
    return `{\n${lines.join(",\n")}\n${pad}}`;
  }
  return JSON.stringify(value);
}

export async function stampPresets({ presetsDir, check = false, write = !check }) {
  const indexPath = path.join(presetsDir, "index.json");
  const provenancePath = path.join(presetsDir, "provenance.json");
  const indexText = await readFile(indexPath, "utf8");
  const provenanceText = await readFile(provenancePath, "utf8");
  const index = JSON.parse(indexText);
  const provenance = JSON.parse(provenanceText);

  const itemsByKind = new Map(
    PRESET_KINDS.map((kind) => [kind, index.items.filter((item) => item.kind === kind)]),
  );
  const problems = [];
  const changes = [];

  for (const kind of PRESET_KINDS) {
    await stampKind({
      presetsDir,
      kind,
      items: itemsByKind.get(kind) ?? [],
      entries: provenance[PROVENANCE_KEYS[kind]] ?? [],
      problems,
      changes,
    });
  }

  if (problems.length > 0) throw catalogueError(problems);

  const counts = countKinds(itemsByKind);
  if (JSON.stringify(index.counts) !== JSON.stringify(counts)) {
    index.counts = counts;
    changes.push({
      kind: "index",
      id: "counts",
      from: "changed",
      to: JSON.stringify(counts),
      bytes: 0,
    });
  }

  const nextIndex = `${JSON.stringify(index, null, 2)}\n`;
  const nextProvenance = formatProvenance(provenance);
  const stale = nextIndex !== indexText || nextProvenance !== provenanceText;

  if (write && stale) {
    if (nextIndex !== indexText) await writeFile(indexPath, nextIndex, "utf8");
    if (nextProvenance !== provenanceText) await writeFile(provenancePath, nextProvenance, "utf8");
  }

  return { changes, counts, stale: stale || changes.length > 0, wrote: write && stale };
}

/** Check one kind's file set against its index and provenance records, then stamp each file. */
async function stampKind({ presetsDir, kind, items, entries, problems, changes }) {
  const directory = path.join(presetsDir, kind);
  const onDisk = sorted(
    (await readdir(directory))
      .filter((file) => file.endsWith(".json"))
      .map((file) => file.slice(0, -5)),
  );
  const indexed = sorted(items.map((item) => item.id));
  if (JSON.stringify(onDisk) !== JSON.stringify(indexed)) {
    problems.push(`${kind}: files on disk and index.json disagree (${diff(onDisk, indexed)})`);
    return;
  }
  const recorded = sorted(entries.map((entry) => entry.id));
  if (JSON.stringify(onDisk) !== JSON.stringify(recorded)) {
    problems.push(
      `${kind}: files on disk and provenance.json disagree (${diff(onDisk, recorded)})`,
    );
    return;
  }
  for (const id of onDisk) {
    await stampEntry({
      directory,
      kind,
      id,
      item: items.find((candidate) => candidate.id === id),
      entry: entries.find((candidate) => candidate.id === id),
      problems,
      changes,
    });
  }
}

/** Validate one preset document against its records and update its digest and size. */
async function stampEntry({ directory, kind, id, item, entry, problems, changes }) {
  const text = await readFile(path.join(directory, `${id}.json`), "utf8");
  const doc = JSON.parse(text);
  checkIdentity(doc, kind, id, problems);
  checkMetadata(doc, kind, id, item, problems);

  const bytes = Buffer.byteLength(text, "utf8");
  const digest = sha256(text);
  if (entry.sha256 === digest && entry.bytes === bytes && item.bytes === bytes) return;
  changes.push({ kind, id, from: entry.sha256.slice(0, 12), to: digest.slice(0, 12), bytes });
  entry.sha256 = digest;
  entry.bytes = bytes;
  item.bytes = bytes;
}

function checkIdentity(doc, kind, id, problems) {
  if (doc.schema !== PRESET_SCHEMA)
    problems.push(`${kind}/${id}: schema is ${JSON.stringify(doc.schema)}`);
  if (doc.id !== id) problems.push(`${kind}/${id}: id is ${JSON.stringify(doc.id)}`);
  if (doc.kind !== kind) problems.push(`${kind}/${id}: kind is ${JSON.stringify(doc.kind)}`);
}

function checkMetadata(doc, kind, id, item, problems) {
  for (const field of SHARED_FIELDS) {
    if (JSON.stringify(item[field]) === JSON.stringify(doc[field])) continue;
    problems.push(
      `${kind}/${id}: index ${field} is ${JSON.stringify(item[field])}, preset has ${JSON.stringify(doc[field])}`,
    );
  }
}

function countKinds(itemsByKind) {
  return Object.fromEntries(
    PRESET_KINDS.map((kind) => [kind, (itemsByKind.get(kind) ?? []).length]),
  );
}

function catalogueError(problems) {
  const error = new Error(`preset catalogue is inconsistent:\n  ${problems.join("\n  ")}`);
  error.problems = problems;
  return error;
}

function diff(a, b) {
  const left = a.filter((value) => !b.includes(value));
  const right = b.filter((value) => !a.includes(value));
  const parts = [];
  if (left.length) parts.push(`only on disk: ${left.join(", ")}`);
  if (right.length) parts.push(`only in metadata: ${right.join(", ")}`);
  return parts.join("; ") || "order differs";
}
