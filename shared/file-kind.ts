/** The kinds the interface's file list renders differently, matching its own classification. */
export type DesignFileKind =
  | "html"
  | "jsx"
  | "tsx"
  | "css"
  | "js"
  | "markdown"
  | "text"
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "document"
  | "design-system"
  | "asset";

const BY_EXTENSION: [DesignFileKind, RegExp][] = [
  ["html", /\.html?$/u],
  ["jsx", /\.jsx$/u],
  ["tsx", /\.tsx$/u],
  ["css", /\.css$/u],
  ["js", /\.[mc]?js$/u],
  ["markdown", /\.(md|markdown)$/u],
  ["pdf", /\.pdf$/u],
  ["document", /\.(docx|pptx|xlsx|rtf|odt|ods|odp|pages|numbers|key)$/u],
  ["image", /\.(png|jpe?g|gif|webp|avif|ico|bmp|svg)$/u],
  ["video", /\.(mp4|webm)$/u],
  ["audio", /\.(mp3|wav|ogg)$/u],
  ["text", /\.(txt|json|csv|tsv|yaml|yml|toml|xml|ts|log)$/u],
];

export function designFileKind(path: string): DesignFileKind {
  const lower = path.toLowerCase();
  if (lower === "design.md" || lower.endsWith("/design.md")) return "design-system";
  return BY_EXTENSION.find(([, pattern]) => pattern.test(lower))?.[0] ?? "asset";
}
