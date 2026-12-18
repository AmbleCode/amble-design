/**
 * Upstream's preview runtime, with the files kept beside a design written into the document.
 * The preview frame has no file server behind it.
 */
import * as runtime from "../upstream/packages/runtime/src/index";
import { inlineAssets } from "../shared/inline-assets";

export * from "../upstream/packages/runtime/src/index";

function inline(document: string, baseHref: string | undefined): string {
  const match = /^workspace:\/\/([^/]+)\/(.*)$/u.exec(baseHref ?? "");
  if (!match) return document;
  return inlineAssets(document, __amble.assets(match[1]!), `${decodeURIComponent(match[2]!)}x`);
}

export function buildPreviewDocument(
  source: string,
  options: Parameters<typeof runtime.buildPreviewDocument>[1] = {},
): string {
  return inline(runtime.buildPreviewDocument(source, options), options.baseHref);
}

export function buildInteractivePreviewDocument(
  source: string,
  options: Parameters<typeof runtime.buildInteractivePreviewDocument>[1] = {},
): string {
  return inline(runtime.buildInteractivePreviewDocument(source, options), options.baseHref);
}
