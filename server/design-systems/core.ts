/** The parts of the generated library bundle that the add-on server uses. */
import type { DesignSystemImportSummary } from "../../shared/actions/design-systems";

export interface LibrarySystem {
  schemaVersion: 1;
  id: string;
  name: string;
  description: string;
  category?: string;
  sampleMode?: "generated" | "custom";
  warnings?: string[];
  importSummary?: DesignSystemImportSummary;
  builtin: boolean;
  status: "draft" | "ready";
  source: { name: string; url?: string; license?: string; systemId?: string };
  sessionDesignId: string | null;
  workspacePath: string;
  thumbnail: string | null;
  issues: string[];
}

export interface LibraryDetail {
  system: LibrarySystem;
  designMd: string;
  previewSource: string;
  fingerprint: string;
}

export interface Library {
  list(): Promise<LibrarySystem[]>;
  get(id: string): Promise<LibraryDetail>;
  create(input: { name: string; description?: string }): Promise<LibraryDetail>;
  update(
    id: string,
    patch: { name?: string; description?: string; sessionDesignId?: string | null },
  ): Promise<LibraryDetail>;
  fork(id: string, name?: string): Promise<LibraryDetail>;
  importFile(file: string, name?: string): Promise<LibraryDetail>;
  importDirectory(root: string): Promise<
    | { status: "imported"; detail: LibraryDetail; summary: DesignSystemImportSummary }
    | { status: "empty"; directoryName: string; summary: DesignSystemImportSummary }
  >;
  recordValidation(
    id: string,
    fingerprint: string,
    issues: string[],
    thumbnail?: string | null,
  ): Promise<LibrarySystem>;
  resetSample(id: string, expectedFingerprint: string): Promise<LibraryDetail>;
  syncPreview(id: string): Promise<LibraryDetail>;
  apply(id: string, destination: string): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface DesignSystemCore {
  DesignSystemLibrary: new (options: { root: string; builtinRoot: string }) => Library;
  generateDesignSystemSample(designMd: string, style?: string): string;
  validateDesignMd(
    designMd: string,
  ): { severity: "error" | "warning" | "info"; path: string; message: string }[];
  builtinFiles: Record<string, string>;
  scanDesignSystem(rootPath: string): Promise<{
    summary: string;
    sourceFiles: string[];
    colors: string[];
    fonts: string[];
    spacing: string[];
    radius: string[];
    shadows: string[];
    extractedAt: string;
  }>;
}

/** Null in a checkout where tools/codesign-ui/build.mjs has not run. */
export function loadDesignSystemCore(): DesignSystemCore | null {
  try {
    return (require("../codesign/generated/core.cjs") as { designSystem: DesignSystemCore })
      .designSystem;
  } catch {
    return null;
  }
}
