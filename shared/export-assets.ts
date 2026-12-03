import { decodeBase64 } from "./bytes";
import { createZip, type ZipEntry } from "./zip";

/**
 * ZIP export model: the design HTML with its inline `data:` assets moved into files, plus a
 * README. Original Amble code. Remote images, fonts and scripts are left as written; the archive
 * does not download anything.
 */

export interface ExtractedAsset {
  path: string;
  mime: string;
  bytes: Uint8Array;
}

export interface ExtractedAssets {
  html: string;
  assets: ExtractedAsset[];
  /** Data URIs left inline because they were too large, too many, not base64 or not an asset type. */
  skipped: number;
}

const MAX_ASSETS = 400;
const MAX_ASSET_BYTES = 12 * 1024 * 1024;
const MAX_TOTAL_ASSET_BYTES = 64 * 1024 * 1024;

const ATTRIBUTE_DATA_URI = /(\b(?:src|href|poster|data-src)\s*=\s*)(["'])(data:[^"'\s]+)\2/giu;
const CSS_DATA_URI = /url\(\s*(["']?)(data:[^"')\s]+)\1\s*\)/giu;

const EXTENSIONS: Readonly<Record<string, string>> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/svg+xml": "svg",
  "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico",
  "image/bmp": "bmp",
  "font/woff2": "woff2",
  "font/woff": "woff",
  "font/ttf": "ttf",
  "font/otf": "otf",
  "application/font-woff": "woff",
  "application/font-woff2": "woff2",
  "application/x-font-ttf": "ttf",
  "application/vnd.ms-fontobject": "eot",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/webm": "weba",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "application/pdf": "pdf",
};

function folderFor(mime: string): string {
  if (mime.startsWith("image/")) return "assets/images";
  if (mime.startsWith("font/") || mime.includes("font")) return "assets/fonts";
  return "assets/media";
}

interface ParsedDataUri {
  mime: string;
  bytes: Uint8Array;
}

function parseDataUri(uri: string): ParsedDataUri | null {
  const match = /^data:([^;,]+)((?:;[^,]*)*),(.*)$/isu.exec(uri);
  if (!match) return null;
  const mime = match[1].trim().toLowerCase();
  if (!EXTENSIONS[mime]) return null;
  const isBase64 = /;base64/iu.test(match[2]);
  if (isBase64) {
    const bytes = decodeBase64(match[3]);
    return bytes && bytes.length > 0 ? { mime, bytes } : null;
  }
  try {
    const bytes = new TextEncoder().encode(decodeURIComponent(match[3]));
    return bytes.length > 0 ? { mime, bytes } : null;
  } catch {
    return null;
  }
}

/** Move every base64 or percent-encoded asset data URI out of the HTML into `assets/` files. */
export function extractInlineAssets(html: string): ExtractedAssets {
  const assets: ExtractedAsset[] = [];
  const byUri = new Map<string, string>();
  let skipped = 0;
  let total = 0;

  function pathFor(uri: string): string | null {
    const known = byUri.get(uri);
    if (known) return known;
    const parsed = parseDataUri(uri);
    if (
      !parsed ||
      parsed.bytes.length > MAX_ASSET_BYTES ||
      assets.length >= MAX_ASSETS ||
      total + parsed.bytes.length > MAX_TOTAL_ASSET_BYTES
    ) {
      skipped += 1;
      return null;
    }
    total += parsed.bytes.length;
    const name = `asset-${String(assets.length + 1).padStart(3, "0")}.${EXTENSIONS[parsed.mime]}`;
    const path = `${folderFor(parsed.mime)}/${name}`;
    assets.push({ path, mime: parsed.mime, bytes: parsed.bytes });
    byUri.set(uri, path);
    return path;
  }

  const withAttributes = html.replace(
    ATTRIBUTE_DATA_URI,
    (whole: string, prefix: string, quote: string, uri: string) => {
      const path = pathFor(uri);
      return path ? `${prefix}${quote}${path}${quote}` : whole;
    },
  );
  const rewritten = withAttributes.replace(
    CSS_DATA_URI,
    (whole: string, _quote: string, uri: string) => {
      const path = pathFor(uri);
      return path ? `url("${path}")` : whole;
    },
  );
  return { html: rewritten, assets, skipped };
}

export interface ArchiveInput {
  title: string;
  html: string;
  /** Local time shown in the README and used for the file stamps. */
  now?: Date;
}

export interface DesignArchive {
  bytes: Uint8Array;
  files: string[];
  assetCount: number;
  skippedAssets: number;
}

export function archiveReadme(input: {
  title: string;
  assets: readonly ExtractedAsset[];
  skipped: number;
  exportedAt: string;
}): string {
  const lines = [
    `${input.title}`,
    "=".repeat(Math.min(72, Math.max(3, input.title.length))),
    "",
    `Exported from Amble Design on ${input.exportedAt}.`,
    "",
    "Files",
    "-----",
    "index.html   The design. Open it in a browser.",
    input.assets.length > 0
      ? `assets/      ${input.assets.length} image, font or media file${input.assets.length === 1 ? "" : "s"} that were embedded in the design as data: URIs.`
      : "assets/      None. The design embeds no images or fonts as data: URIs.",
    "README.txt   This file.",
    "",
    "Notes",
    "-----",
    "- Remote images, fonts and scripts that the design links to are not included and still load",
    "  from their original addresses when you open index.html.",
    "- Scripts in the design are kept as written. Open files from people you trust.",
    input.skipped > 0
      ? `- ${input.skipped} embedded data: URI${input.skipped === 1 ? " was" : "s were"} left inline in index.html (too large, not base64 or not an asset type).`
      : "- Every embedded base64 asset was extracted.",
    "",
  ];
  return lines.join("\n");
}

/** Build the ZIP for one design: `index.html`, `assets/**` and `README.txt`. */
export function buildDesignArchive(input: ArchiveInput): DesignArchive {
  const now = input.now ?? new Date();
  const extracted = extractInlineAssets(input.html);
  const entries: ZipEntry[] = [
    { path: "index.html", data: extracted.html },
    ...extracted.assets.map((asset) => ({ path: asset.path, data: asset.bytes })),
    {
      path: "README.txt",
      data: archiveReadme({
        title: input.title,
        assets: extracted.assets,
        skipped: extracted.skipped,
        exportedAt: now.toISOString().slice(0, 10),
      }),
    },
  ];
  return {
    bytes: createZip(entries, { now }),
    files: entries.map((entry) => entry.path),
    assetCount: extracted.assets.length,
    skippedAssets: extracted.skipped,
  };
}
