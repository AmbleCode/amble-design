/**
 * A design's preview is a self-contained document in a sandbox with no file server behind it, so
 * references to the files kept beside a design are written into the page before it is shown,
 * checked or exported. The stored page is never changed.
 */
export interface DesignAsset {
  content: string;
  encoding: "utf8" | "base64";
}

/** Keyed by the file's path inside the design, forward slashes. */
export type DesignAssets = ReadonlyMap<string, DesignAsset>;

const MIME: Record<string, string> = {
  css: "text/css",
  js: "text/javascript",
  mjs: "text/javascript",
  json: "application/json",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  mp4: "video/mp4",
  webm: "video/webm",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  pdf: "application/pdf",
};

export function assetMime(path: string): string {
  return MIME[path.slice(path.lastIndexOf(".") + 1).toLowerCase()] ?? "text/plain";
}

export function assetDataUrl(path: string, asset: DesignAsset): string {
  const mime = assetMime(path);
  return asset.encoding === "base64"
    ? `data:${mime};base64,${asset.content}`
    : `data:${mime};charset=utf-8,${encodeURIComponent(asset.content)}`;
}

/** The design file a reference points at, or null when it leaves the design. */
export function resolveAssetPath(reference: string, from = ""): string | null {
  let value = reference.trim().replace(/^workspace:\/\/[^/]+\//u, "/");
  const rooted = value.startsWith("/") && reference.startsWith("workspace:");
  if (rooted) value = value.slice(1);
  if (!value || /^(?:[a-z][a-z0-9+.-]*:|\/|#|\?)/iu.test(value)) return null;
  value = value.split(/[?#]/u)[0]!;
  const parts = rooted ? [] : from.split("/").slice(0, -1);
  for (const raw of value.split("/")) {
    let part = raw;
    try {
      part = decodeURIComponent(raw);
    } catch {
      return null;
    }
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.join("/") || null;
}

const CSS_URL = /url\(\s*(["']?)([^"')]+)\1\s*\)/gu;

function inlineCss(css: string, from: string, assets: DesignAssets): string {
  return css.replace(CSS_URL, (whole, _quote: string, reference: string) => {
    const path = resolveAssetPath(reference, from);
    const asset = path ? assets.get(path) : undefined;
    return path && asset ? `url("${assetDataUrl(path, asset)}")` : whole;
  });
}

function attribute(tag: string, name: string): string | null {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>"']+))`, "iu").exec(
    tag,
  );
  return match ? (match[1] ?? match[2] ?? match[3] ?? "") : null;
}

export function inlineAssets(html: string, assets: DesignAssets, from = "index.html"): string {
  if (!assets.size) return html;
  const found = (reference: string) => {
    const path = resolveAssetPath(reference, from);
    const asset = path ? assets.get(path) : undefined;
    return path && asset ? { path, asset } : null;
  };
  const text = (asset: DesignAsset) => (asset.encoding === "utf8" ? asset.content : null);

  let out = html.replace(/<link\b[^>]*>/giu, (tag) => {
    if (!/\brel\s*=\s*["']?stylesheet\b/iu.test(tag)) return tag;
    const hit = found(attribute(tag, "href") ?? "");
    const css = hit ? text(hit.asset) : null;
    if (!hit || css === null) return tag;
    return `<style>${inlineCss(css, hit.path, assets).replace(/<\/style/giu, "<\\/style")}</style>`;
  });
  out = out.replace(/(<script\b[^>]*>)(\s*<\/script>)/giu, (whole, open: string, close: string) => {
    const hit = found(attribute(open, "src") ?? "");
    const code = hit ? text(hit.asset) : null;
    if (!hit || code === null) return whole;
    const stripped = open.replace(/\ssrc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/iu, "");
    return `${stripped}${code.replace(/<\/script/giu, "<\\/script")}${close}`;
  });
  out = out.replace(
    /<(?:img|source|video|audio|image|use|input|link|object|embed)\b[^>]*>/giu,
    (tag) =>
      tag.replace(
        /(\s(?:src|href|poster|data|xlink:href)\s*=\s*)(?:"([^"]*)"|'([^']*)')/giu,
        (whole, name: string, double: string | undefined, single: string | undefined) => {
          const hit = found(double ?? single ?? "");
          return hit ? `${name}"${assetDataUrl(hit.path, hit.asset)}"` : whole;
        },
      ),
  );
  // Stylesheets and style attributes written in the page itself.
  out = out.replace(
    /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/giu,
    (_whole, open: string, css: string, close: string) =>
      `${open}${inlineCss(css, from, assets)}${close}`,
  );
  return out.replace(
    /(\sstyle\s*=\s*")([^"]*)(")/giu,
    (_whole, open: string, css: string, close: string) =>
      `${open}${inlineCss(css.replace(/&quot;/gu, "'"), from, assets).replace(/"/gu, "'")}${close}`,
  );
}

/** A data address that also survives an unquoted `url()` and a single-quoted string. */
function embeddable(path: string, asset: DesignAsset): string {
  return assetDataUrl(path, asset).replace(
    /['()]/gu,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * `inlineAssets` for a file that leaves Amble. A JSX source writes its references inside script,
 * where no tag is recognised, so every quoted `src`, `href`, `poster` and `srcset` and every
 * `url()` that names a design file is replaced too. Only the reference is rewritten, so the
 * quotes around it stay as written.
 */
export function inlineExportAssets(
  source: string,
  assets: DesignAssets,
  from = "index.html",
): string {
  if (!assets.size) return source;
  const address = (reference: string): string | null => {
    const path = resolveAssetPath(reference, from);
    const asset = path ? assets.get(path) : undefined;
    return path && asset ? embeddable(path, asset) : null;
  };
  return inlineAssets(source, assets, from)
    .replace(
      /(\b(?:src|href|poster)\s*=\s*)(["'])([^"'\r\n]+)\2/giu,
      (whole, name: string, quote: string, reference: string) => {
        const url = address(reference);
        return url ? `${name}${quote}${url}${quote}` : whole;
      },
    )
    .replace(
      /(\bsrcset\s*=\s*)(["'])([^"'\r\n]+)\2/giu,
      (whole, name: string, quote: string, list: string) => {
        // A data address holds commas, so one already in the list leaves it alone.
        if (/data:/iu.test(list)) return whole;
        const candidates = list.split(",").map((candidate) => {
          const [reference = "", ...descriptor] = candidate.trim().split(/\s+/u);
          return [address(reference) ?? reference, ...descriptor].join(" ");
        });
        return `${name}${quote}${candidates.join(", ")}${quote}`;
      },
    )
    .replace(
      /(url\(\s*["']?)([^"')\s][^"')]*?)(["']?\s*\))/gu,
      (whole, open: string, reference: string, close: string) => {
        const url = address(reference);
        return url ? `${open}${url}${close}` : whole;
      },
    );
}
