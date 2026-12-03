import type { DesignRevisionInfo } from "../../shared/design";
import { t } from "../i18n";

/** "12.3 KB" style size; plain bytes under 1 KB. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Local date and time of a revision. */
export function formatRevisionTime(at: number): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** How a revision came to exist, or an empty string when the store did not record it. */
export function revisionOrigin(info: Pick<DesignRevisionInfo, "source" | "from">): string {
  switch (info.source) {
    case "create":
      return t("revisions.source.create");
    case "edit":
      return t("revisions.source.edit");
    case "import":
      return t("revisions.source.import");
    case "duplicate":
      return t("revisions.source.duplicate");
    case "restore":
      return info.from
        ? t("revisions.source.restoreFrom", { from: info.from })
        : t("revisions.source.restore");
    default:
      return "";
  }
}

/** Choices for the revision a diff compares against: null is the current revision. */
export function diffBases(
  revisions: readonly DesignRevisionInfo[],
  selected: number,
): { revision: number | null; label: string }[] {
  const options: { revision: number | null; label: string }[] = [
    { revision: null, label: t("revisions.diff.current") },
  ];
  for (const info of revisions) {
    if (info.current || info.revision === selected) continue;
    options.push({
      revision: info.revision,
      label: t("revisions.diff.revision", { revision: info.revision }),
    });
  }
  return options;
}

/** The older and newer revision numbers of a comparison, so additions always read as "newer". */
export function orderedPair(
  selected: number,
  base: number | null,
  current: number,
): { older: number; newer: number } {
  const other = base ?? current;
  return selected <= other ? { older: selected, newer: other } : { older: other, newer: selected };
}
