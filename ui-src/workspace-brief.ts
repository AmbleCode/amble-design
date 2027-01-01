import { useCodesignStore } from "../upstream/apps/desktop/src/renderer/src/store";
import { commentsRequest, type ReviewNote } from "../shared/review-request";

/** Puts an edit request, with any pending comments it covers, in the workspace chat box. */
export async function sendDesignRequest(request = "", commentId?: string): Promise<void> {
  const { currentDesignId, comments, pushToast } = useCodesignStore.getState();
  const notes = comments.filter(
    (comment) =>
      comment.designId === currentDesignId &&
      comment.kind === "edit" &&
      comment.status === "pending" &&
      (commentId === undefined || comment.id === commentId),
  );
  const brief = [
    request.trim(),
    notes.length
      ? `Read the pending review comments with list_design_comments. Address these comments and mark them resolved with resolve_design_comment after saving: ${notes.map((note) => note.id).join(", ")}.`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  await handOver(currentDesignId, brief);
}

/**
 * Puts every pending comment of the open design, written out, in the workspace chat box. They are
 * read again first, so one an agent has just resolved is left out.
 */
export async function sendAllComments(): Promise<void> {
  const { currentDesignId, pushToast } = useCodesignStore.getState();
  if (!currentDesignId) return;
  try {
    const api = __amble.api as {
      comments: { listPendingEdits(designId: string): Promise<ReviewNote[]> };
    };
    const notes = await api.comments.listPendingEdits(currentDesignId);
    if (notes.length) await handOver(currentDesignId, commentsRequest(notes));
    await useCodesignStore.getState().loadCommentsForCurrentDesign();
  } catch (cause) {
    pushToast({ variant: "error", title: cause instanceof Error ? cause.message : String(cause) });
  }
}

async function handOver(designId: string | null, brief: string): Promise<void> {
  const { pushToast } = useCodesignStore.getState();
  try {
    const how = await __amble.sendRequest(designId, brief);
    pushToast({
      variant: "success",
      title:
        how === "sent"
          ? "Added to the chat box. Review it, then send."
          : "Request copied. Paste it into Amble workspace chat.",
    });
  } catch (cause) {
    pushToast({
      variant: "error",
      title: cause instanceof Error ? cause.message : "Could not hand over the request.",
    });
  }
}
