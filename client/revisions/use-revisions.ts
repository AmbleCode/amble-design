import { useQuery } from "@tanstack/react-query";
import { useRpc } from "@amble/plugin/client";
import { useCallback, useState } from "react";
import {
  listDesignRevisions,
  readDesignRevision,
  restoreDesignRevision,
} from "../../shared/actions";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { useAdoptState } from "./use-adopt";

/** Revisions of the open design. The key carries the artifact revision, so a save refetches. */
export function useRevisionList() {
  const { data, session } = useStudio();
  const artifactId = session.activeDesignId;
  const current = data.artifacts.find((artifact) => artifact.id === artifactId)?.revision ?? 0;
  const list = useRpc(listDesignRevisions);
  return useQuery({
    queryKey: [...data.queryKey, "revisions", artifactId, current],
    queryFn: () => list({ ...data.scope, artifactId: artifactId as string }),
    enabled: Boolean(artifactId),
  });
}

/** One stored revision's HTML. A stored revision never changes, so it is cached for good. */
export function useRevisionDocument(revision: number | null) {
  const { data, session } = useStudio();
  const artifactId = session.activeDesignId;
  const read = useRpc(readDesignRevision);
  return useQuery({
    queryKey: [...data.queryKey, "revision", artifactId, revision],
    queryFn: () =>
      read({ ...data.scope, artifactId: artifactId as string, revision: revision as number }),
    enabled: Boolean(artifactId) && revision !== null,
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export interface RestoreApi {
  pending: boolean;
  error: string | null;
  restore(revision: number): Promise<void>;
  clearError(): void;
}

/** Restore an earlier revision as a new one, then adopt the result like any other save. */
export function useRestoreRevision(): RestoreApi {
  const { data, session, actions } = useStudio();
  const adopt = useAdoptState();
  const rpc = useRpc(restoreDesignRevision);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const artifactId = session.activeDesignId;
  const { snapshot, scope, refresh } = data;
  const { closeRevision } = session;
  const { setNotice } = actions;

  const restore = useCallback(
    async (revision: number) => {
      if (!artifactId || !snapshot) return;
      setPending(true);
      setError(null);
      try {
        const state = await rpc({
          ...scope,
          artifactId,
          revision,
          expectedRevision: snapshot.revision,
        });
        adopt(state);
        closeRevision();
        setNotice(
          t("revisions.restored", {
            from: revision,
            to: state.document?.artifact.revision ?? "",
          }).trim(),
        );
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        refresh();
      } finally {
        setPending(false);
      }
    },
    [adopt, artifactId, snapshot, rpc, scope, closeRevision, setNotice, refresh],
  );

  return { pending, error, restore, clearError: () => setError(null) };
}
