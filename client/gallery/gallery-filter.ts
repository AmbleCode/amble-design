import { designKindLabels, type DesignArtifact, type DesignKind } from "../../shared/design";

export type GalleryKindFilter = "all" | DesignKind;

export const GALLERY_KIND_FILTERS: readonly GalleryKindFilter[] = [
  "all",
  "page",
  "deck",
  "one-pager",
  "ui-kit",
];

export const GALLERY_PAGE_SIZE = 24;

export function filterArtifacts(
  artifacts: readonly DesignArtifact[],
  query: string,
  kind: GalleryKindFilter,
): DesignArtifact[] {
  const needle = query.trim().toLowerCase();
  return artifacts.filter((artifact) => {
    if (kind !== "all" && artifact.kind !== kind) return false;
    if (!needle) return true;
    return `${artifact.title} ${artifact.id} ${designKindLabels[artifact.kind]}`
      .toLowerCase()
      .includes(needle);
  });
}

export function formatUpdated(at: number, now: number): string {
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}
