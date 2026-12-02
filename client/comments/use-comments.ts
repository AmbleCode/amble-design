import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRpc } from "@amble/plugin/client";
import { useCallback, useMemo, useState } from "react";
import {
  addDesignComment,
  deleteDesignComment,
  listDesignComments,
  resolveDesignComment,
  updateDesignComment,
} from "../../shared/actions";
import type { CommentTarget, DesignComment } from "../../shared/comments";
import { useStudio } from "../state/studio-context";

/** Agents resolve comments while the panel is open; this is how those changes appear. */
const COMMENT_POLL_MS = 8000;

export interface CommentsApi {
  artifactId: string | null;
  comments: readonly DesignComment[];
  revision: number;
  loading: boolean;
  busy: boolean;
  error: string | null;
  add(text: string, target: CommentTarget | null): Promise<boolean>;
  edit(id: string, text: string): Promise<boolean>;
  setResolved(id: string, resolved: boolean): Promise<boolean>;
  remove(id: string): Promise<boolean>;
}

interface CommentsState {
  artifactId: string;
  revision: number;
  comments: DesignComment[];
}

/** Comments for the open design: one query, four mutations, all through the comment RPCs. */
export function useDesignComments(): CommentsApi {
  const { data, session, host, platform } = useStudio();
  const queryClient = useQueryClient();
  const list = useRpc(listDesignComments);
  const add = useRpc(addDesignComment);
  const update = useRpc(updateDesignComment);
  const resolve = useRpc(resolveDesignComment);
  const remove = useRpc(deleteDesignComment);
  const artifactId = session.activeDesignId;
  const { scope } = data;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const queryKey = useMemo(
    () => ["amble-design-comments", host.id, scope.projectId, scope.workspaceId, artifactId],
    [host.id, scope.projectId, scope.workspaceId, artifactId],
  );
  const query = useQuery({
    queryKey,
    queryFn: () => list({ ...scope, artifactId: artifactId! }),
    enabled: Boolean(artifactId) && platform === "web",
    refetchInterval: COMMENT_POLL_MS,
  });
  const state = query.data as CommentsState | undefined;
  const revision = state?.revision ?? 1;
  const { refetch } = query;

  const run = useCallback(
    async (action: (expectedRevision: number) => Promise<CommentsState>): Promise<boolean> => {
      if (!artifactId) return false;
      setBusy(true);
      setError(null);
      try {
        queryClient.setQueryData(queryKey, await action(revision));
        return true;
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        // A revision conflict means someone else changed the comments; show the current ones.
        void refetch();
        return false;
      } finally {
        setBusy(false);
      }
    },
    [artifactId, queryClient, queryKey, refetch, revision],
  );

  return {
    artifactId,
    comments: state?.comments ?? [],
    revision,
    loading: query.isPending && Boolean(artifactId),
    busy,
    error: error ?? (query.isError && query.error instanceof Error ? query.error.message : null),
    add: (text, target) =>
      run((expectedRevision) =>
        add({
          ...scope,
          artifactId: artifactId!,
          text,
          target,
          author: "person",
          expectedRevision,
        }),
      ),
    edit: (id, text) =>
      run((expectedRevision) =>
        update({ ...scope, artifactId: artifactId!, commentId: id, text, expectedRevision }),
      ),
    setResolved: (id, resolved) =>
      run((expectedRevision) =>
        resolve({ ...scope, artifactId: artifactId!, commentId: id, resolved, expectedRevision }),
      ),
    remove: (id) =>
      run((expectedRevision) =>
        remove({ ...scope, artifactId: artifactId!, commentId: id, expectedRevision }),
      ),
  };
}
