export interface ImportResult {
  counts: Record<string, number>;
  skippedTemplates: number;
  skippedSkills: number;
  bytes: number;
}
export const OPEN_DESIGN: { name: string; repository: string; commit: string; license: string };
export const OPEN_CODESIGN: { name: string; repository: string; commit: string; license: string };
export const TEMPLATE_TEXT_CAP_BYTES: number;
export const MAX_FILE_CHARS: number;
export const OWN_SKILLS: string[];
export function frontmatter(text: string): {
  top: Record<string, string>;
  od: Record<string, string>;
};
export function detectLicense(text: string): {
  license: "MIT" | "Apache-2.0" | null;
  holder: string | null;
};
export function normaliseText(text: string): string;
export function referencesLocalAsset(html: string): boolean;
export const CODESIGN_TEMPLATES: string;
export const NOT_IMPORTED: { path: string; reason: string }[];
export interface ImportedPreset {
  preset: {
    id: string;
    kind: string;
    name: string;
    summary: string;
    category: string;
    files: { path: string; mediaType: string; content: string }[];
  };
  sourcePath: string;
  modification?: string;
}
export function renameUpstream(text: string): string;
export function importCodesign(codesign: string): Promise<
  Record<
    "system" | "skill" | "scaffold",
    { presets: ImportedPreset[]; provenance: { id: string }[] }
  >
>;
export function presetText(
  entry: ImportedPreset,
  origin: { repository: string; commit: string },
): string;
export function presetIndexFields(preset: ImportedPreset["preset"]): Record<string, unknown>;
export function assertPinned(checkout: string, commit: string, paths: string[]): void;
export function runImport(options: {
  source: string;
  codesign?: string | null;
  out: string;
  licenseOut?: string | null;
  verifyPins?: boolean;
}): Promise<ImportResult>;
