import type { CommentTarget, DesignComment } from "../../shared/comments";
import { t } from "../i18n";

/** Short description of what a comment points at: `<h1> "Build apps from your phone"`. */
export function targetLabel(target: CommentTarget | null): string {
  if (!target) return t("comments.target.whole");
  return target.snippet
    ? t("comments.target.element", { tag: target.tag, snippet: target.snippet })
    : t("comments.target.tag", { tag: target.tag });
}

export function openCount(comments: readonly DesignComment[]): number {
  return comments.filter((comment) => comment.status === "open").length;
}

export type CommentFilter = "open" | "resolved" | "all";

export function filterComments(
  comments: readonly DesignComment[],
  filter: CommentFilter,
): DesignComment[] {
  return comments.filter((comment) => filter === "all" || comment.status === filter);
}

/**
 * A plain-text brief of the open comments for an agent. The host SDK can start an agent, but only
 * with a provider the person has not chosen here, so the panel copies this text instead.
 */
export function commentBrief(input: {
  artifactId: string;
  title: string;
  revision: number;
  comments: readonly DesignComment[];
}): string {
  const open = input.comments.filter((comment) => comment.status === "open");
  const lines = [
    t("comments.brief.intro", {
      title: input.title,
      id: input.artifactId,
      revision: input.revision,
    }),
    "",
  ];
  for (const comment of open) {
    lines.push(`${comment.number}. ${comment.text.replace(/\s*\n+\s*/gu, " ")}`);
    lines.push(
      `   ${
        comment.target
          ? t("comments.brief.element", {
              tag: comment.target.tag,
              selector: comment.target.selector,
              snippet: comment.target.snippet || "-",
            })
          : t("comments.brief.whole")
      } (id ${comment.id})`,
    );
  }
  return lines.join("\n");
}
