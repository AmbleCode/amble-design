import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import type { DesignScope } from "../design-service";
import { inside, workspaceRoot } from "../project/folder";

/**
 * Skills, snippets and references a person keeps in their project, beside the bundled ones:
 * `design-presets/<kind>/<id>.<ext>` for one file, or `design-presets/<kind>/<id>/` for several.
 * An id that matches a bundled preset replaces it, which is how a bundled one is edited.
 */
export const PROJECT_PRESETS = "design-presets";
export const PRESET_KINDS = ["system", "skill", "template", "craft", "scaffold"] as const;
export type PresetKind = (typeof PRESET_KINDS)[number];

const ID = /^[a-z0-9][a-z0-9._-]{0,63}$/u;
const TYPES: Record<string, string> = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".jsx": "text/jsx",
  ".md": "text/markdown",
  ".svg": "image/svg+xml",
  ".ts": "text/typescript",
  ".tsx": "text/tsx",
  ".txt": "text/plain",
};
const MAX_FILE_BYTES = 300_000;
const MAX_PRESETS = 100;
const MAX_FILES = 50;
const ENTRY = ["SKILL.md", "DESIGN.md", "index.html", "example.html"];

interface ProjectPreset {
  id: string;
  kind: PresetKind;
  folder: string;
  files: string[];
  entry: string;
}

async function textFiles(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
  const files: string[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !TYPES[path.extname(entry.name).toLowerCase()]) continue;
    if ((await stat(path.join(folder, entry.name))).size <= MAX_FILE_BYTES) files.push(entry.name);
  }
  return files.sort().slice(0, MAX_FILES);
}

async function found(
  scope: DesignScope,
  context: PluginHandlerContext,
  kind: PresetKind,
): Promise<ProjectPreset[]> {
  let folder: string;
  try {
    folder = await inside(await workspaceRoot(scope, context), `${PROJECT_PRESETS}/${kind}`);
  } catch {
    // No project folder to read: the bundled catalogue still works.
    return [];
  }
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
  const presets: ProjectPreset[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (presets.length === MAX_PRESETS) break;
    if (entry.isDirectory() && ID.test(entry.name)) {
      const files = await textFiles(path.join(folder, entry.name));
      const main = ENTRY.find((name) => files.includes(name)) ?? files[0];
      if (main) {
        const own = path.join(folder, entry.name);
        presets.push({ id: entry.name, kind, folder: own, files, entry: main });
      }
      continue;
    }
    const extension = path.extname(entry.name);
    const id = entry.name.slice(0, -extension.length || undefined);
    if (!entry.isFile() || !TYPES[extension.toLowerCase()] || !ID.test(id)) continue;
    if ((await stat(path.join(folder, entry.name))).size > MAX_FILE_BYTES) continue;
    presets.push({ id, kind, folder, files: [entry.name], entry: entry.name });
  }
  return presets;
}

async function summary(preset: ProjectPreset) {
  const text = await readFile(path.join(preset.folder, preset.entry), "utf8");
  const described =
    /^description:[ \t]*(\S.*)$/mu.exec(text)?.[1] ??
    text.split("\n").find((line) => /^[\p{L}\p{N}]/u.test(line.trim()) && !line.includes(": ")) ??
    "";
  return {
    id: preset.id,
    kind: preset.kind,
    name: preset.id,
    summary: described.trim().slice(0, 400) || "Kept in this project.",
    license: "project",
    category: "This project",
    fileCount: preset.files.length,
    entry: preset.entry,
    creatable: false,
  };
}

export async function listProjectPresets(
  scope: DesignScope,
  context: PluginHandlerContext,
  kind: PresetKind,
  query = "",
) {
  const words = query.toLowerCase().split(/\s+/u).filter(Boolean);
  const all = await Promise.all((await found(scope, context, kind)).map(summary));
  return all.filter((item) => {
    const text = `${item.id} ${item.category} ${item.summary}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** Null when the project has no preset of that id, so the bundled one is read. */
export async function getProjectPreset(
  scope: DesignScope,
  context: PluginHandlerContext,
  kind: PresetKind,
  id: string,
  file?: string,
) {
  const preset = (await found(scope, context, kind)).find((entry) => entry.id === id);
  if (!preset) return null;
  const wanted = file ?? preset.entry;
  // Only a listed name is read, so a path cannot leave the preset.
  if (!preset.files.includes(wanted)) {
    throw new Error("LYRE_DESIGN_PRESET_FILE_NOT_FOUND: That preset has no such file.");
  }
  return {
    preset: { ...(await summary(preset)), files: preset.files },
    file: {
      path: wanted,
      mediaType: TYPES[path.extname(wanted).toLowerCase()]!,
      content: await readFile(path.join(preset.folder, wanted), "utf8"),
    },
  };
}
