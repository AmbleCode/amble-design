/**
 * The documents an export is made from: the source a stub page points at, the design's files
 * written in, and upstream's standalone wrapper so a JSX source opens in any browser.
 */
import {
  inlineExportAssets,
  type DesignAsset,
  type DesignAssets,
} from "../../shared/inline-assets";
import type { ChecksCore } from "../checks/core";
import { isTextPath } from "../files/store";

export type DesignFiles = ReadonlyMap<string, Uint8Array>;

export function designAssets(files: DesignFiles): DesignAssets {
  return new Map(
    [...files].map(([path, bytes]): [string, DesignAsset] => {
      const encoding = isTextPath(path) ? ("utf8" as const) : ("base64" as const);
      return [path, { content: Buffer.from(bytes).toString(encoding), encoding }];
    }),
  );
}

/** A plain page or fragment, as opposed to a JSX source. Upstream's exporters decide the same way. */
export function isHtmlSource(source: string): boolean {
  const trimmed = source.trimStart();
  return trimmed.startsWith("<") && !/^<\p{Lu}/u.test(trimmed);
}

/** The page itself, or the design file it says its source lives in. */
export function resolveSource(
  core: ChecksCore,
  html: string,
  files: DesignFiles,
): { source: string; path: string } {
  const reference = core.findArtifactSourceReference(html);
  const found = reference ? files.get(reference) : undefined;
  if (reference && found) {
    return { source: Buffer.from(found).toString("utf8"), path: reference };
  }
  return { source: html, path: isHtmlSource(html) ? "index.html" : "App.jsx" };
}

/** A page that runs on its own from the source. */
export function standaloneDocument(core: ChecksCore, source: string): string {
  return core.buildStandaloneDocument(
    source,
    isHtmlSource(source) ? { path: "index.html" } : {},
  );
}

/** The same with the design's files inside, for a single file that leaves Amble. */
export function selfContainedDocument(
  core: ChecksCore,
  source: string,
  files: DesignFiles,
): string {
  // Before wrapping: the wrapper stores a JSX source as a string, which hides its quotes.
  return standaloneDocument(core, inlineExportAssets(source, designAssets(files)));
}

/** For an archive that holds the files themselves, so addresses into the workspace become relative. */
export function archiveDocument(core: ChecksCore, source: string): string {
  return standaloneDocument(core, source.replace(/workspace:\/\/[^/"'\s)]+\//gu, ""));
}
