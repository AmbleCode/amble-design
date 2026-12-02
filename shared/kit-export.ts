import { createZip, type ZipEntry } from "./zip";

/**
 * Portable design-kit export. A kit is the human-readable component showcase for a
 * design system (`system/kit.html` or `components.html`), plus the tokens and usage
 * docs that make it usable outside Amble. Original Amble code; the source files are
 * bundled read-only presets, never project files.
 */

export interface KitFile {
  path: string;
  content: string;
}

export interface KitArchiveInput {
  title: string;
  systemId: string;
  license: string;
  kitPath: string;
  files: readonly KitFile[];
  now?: Date;
}

export interface KitArchive {
  bytes: Uint8Array;
  files: string[];
}

/** A stable, de-duplicated set of kit files that exist in the preset. */
export function kitBundlePaths(files: readonly string[], kitPath: string | null): string[] {
  const has = new Set(files);
  const preferred = [
    kitPath,
    kitPath === "system/kit.dark.html" ? "system/kit.html" : "system/kit.dark.html",
    "components.html",
    "components.manifest.json",
    "tokens.css",
    "design-tokens.json",
    "tailwind-v4.css",
    "manifest.json",
    "DESIGN.md",
    "USAGE.md",
  ];
  const paths: string[] = [];
  if (kitPath) paths.push(kitPath);
  for (const path of preferred) {
    if (path && has.has(path)) paths.push(path);
  }
  return [...new Set(paths)];
}

/** Title for the editable design that "Save kit as design" creates. */
export function kitDesignTitle(systemName: string, kitPath: string): string {
  return kitPath === "system/kit.dark.html" ? `${systemName} dark kit` : `${systemName} kit`;
}

/** A ready prompt that points an agent at this kit without copying the whole file. */
export function kitReferenceBrief(input: {
  systemId: string;
  systemName: string;
  kitPath: string;
}): string {
  return [
    `Use the ${input.systemName} design system in this project.`,
    `Call get_design_preset with kind "system" and id "${input.systemId}".`,
    `Read ${input.kitPath} for the component kit, tokens.css for tokens, and DESIGN.md for the rules.`,
    "Reuse its tokens and components instead of inventing a style.",
  ].join("\n");
}

export function kitArchiveReadme(input: {
  title: string;
  systemId: string;
  license: string;
  kitPath: string;
  files: readonly string[];
  exportedAt: string;
}): string {
  const rule = "=".repeat(Math.min(72, Math.max(3, input.title.length)));
  const lines = [
    input.title,
    rule,
    "",
    `A portable design kit exported from Amble Design on ${input.exportedAt}.`,
    "",
    `Source system: ${input.systemId}`,
    `Licence: ${input.license || "see the source system"}`,
    "",
    "Files",
    "-----",
    ...input.files.map((path) =>
      path === input.kitPath ? `${path}\tThe component kit. Open it in a browser.` : `${path}`,
    ),
    "README.txt\tThis file.",
    "",
    "Notes",
    "-----",
    "- The kit and token files come from the bundled reference preset.",
    "- Remote images, fonts and scripts stay linked; this archive does not download anything.",
    "- Names, logos and styles belong to their owners. Check the licence before publishing.",
    "",
  ];
  return lines.join("\n");
}

/** Build a ZIP of the kit, its tokens and docs, plus a README. */
export function buildKitArchive(input: KitArchiveInput): KitArchive {
  if (input.files.length === 0) {
    throw new Error("LYRE_DESIGN_KIT_EMPTY: The design system has no kit files to export.");
  }
  const now = input.now ?? new Date();
  const seen = new Set<string>();
  const entries: ZipEntry[] = [];
  for (const file of input.files) {
    if (seen.has(file.path)) continue;
    seen.add(file.path);
    entries.push({ path: file.path, data: file.content });
  }
  entries.push({
    path: "README.txt",
    data: kitArchiveReadme({
      title: input.title,
      systemId: input.systemId,
      license: input.license,
      kitPath: input.kitPath,
      files: input.files.map((file) => file.path),
      exportedAt: now.toISOString().slice(0, 10),
    }),
  });
  return {
    bytes: createZip(entries, { now }),
    files: entries.map((entry) => entry.path),
  };
}
