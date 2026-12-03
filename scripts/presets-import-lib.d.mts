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
export function runImport(options: {
  source: string;
  codesign?: string | null;
  out: string;
  licenseOut?: string | null;
  verifyPins?: boolean;
}): Promise<ImportResult>;
