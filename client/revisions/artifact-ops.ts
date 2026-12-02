import { useQueryClient } from "@tanstack/react-query";
import { useRpc } from "@amble/plugin/client";
import { useCallback, useMemo, useState } from "react";
import { duplicateDesignArtifact, reorderDesignArtifacts } from "../../shared/actions";
import { t } from "../i18n";
import { moveId } from "../state/session";
import { useStudio } from "../state/studio-context";

export interface ArtifactOps {
  pending: boolean;
  /** Copy a design. `open` gives the copy a tab and shows it. */
  duplicate(artifactId: string, open: boolean): void;
  /** Move a design earlier (negative) or later (positive) in the gallery order. */
  move(artifactId: string, delta: number): void;
  canMove(artifactId: string, delta: number): boolean;
}

/** Duplicate and gallery ordering for the tab menu and the gallery cards. */
export function useArtifactOps(): ArtifactOps {
  const { data, draft, session, actions } = useStudio();
  const queryClient = useQueryClient();
  const duplicateRpc = useRpc(duplicateDesignArtifact);
  const reorderRpc = useRpc(reorderDesignArtifacts);
  const [pending, setPending] = useState(false);
  const { snapshot, scope, queryKey, documentKey, artifacts, refresh } = data;
  const { setNotice } = actions;
  const { resetTo } = draft;
  const { openDesign } = session;

  const run = useCallback(
    async (work: () => Promise<void>) => {
      setPending(true);
      try {
        await work();
      } catch (cause) {
        setNotice(
          t("ops.failed", { message: cause instanceof Error ? cause.message : String(cause) }),
        );
        refresh();
      } finally {
        setPending(false);
      }
    },
    [setNotice, refresh],
  );

  return useMemo<ArtifactOps>(
    () => ({
      pending,
      canMove(artifactId, delta) {
        const ids = artifacts.map((artifact) => artifact.id);
        const next = moveId(ids, artifactId, delta);
        return next.some((id, index) => id !== ids[index]);
      },
      duplicate(artifactId, open) {
        if (!snapshot || pending) return;
        void run(async () => {
          const state = await duplicateRpc({
            ...scope,
            artifactId,
            expectedRevision: snapshot.revision,
          });
          queryClient.setQueryData(queryKey, state.snapshot);
          const copy = state.document;
          if (copy) {
            queryClient.setQueryData(documentKey(copy.artifact.id), copy);
            resetTo(copy.artifact.id, copy.html);
            if (open) openDesign(copy.artifact.id);
            setNotice(t("ops.duplicated", { title: copy.artifact.title }));
          }
        });
      },
      move(artifactId, delta) {
        if (!snapshot || pending) return;
        const ids = artifacts.map((artifact) => artifact.id);
        const next = moveId(ids, artifactId, delta);
        if (next.every((id, index) => id === ids[index])) return;
        void run(async () => {
          const state = await reorderRpc({
            ...scope,
            artifactIds: next,
            expectedRevision: snapshot.revision,
          });
          queryClient.setQueryData(queryKey, state.snapshot);
        });
      },
    }),
    [
      artifacts,
      documentKey,
      duplicateRpc,
      openDesign,
      pending,
      queryClient,
      queryKey,
      reorderRpc,
      resetTo,
      run,
      scope,
      setNotice,
      snapshot,
    ],
  );
}
