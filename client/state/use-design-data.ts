import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRpc } from "@amble/plugin/client";
import { useCallback, useEffect, useMemo, type MutableRefObject } from "react";
import {
  getDesignPreset,
  listDesignArtifacts,
  listDesignPresets,
  readDesignArtifact,
} from "../../shared/actions";
import type { DesignDocument, DesignSnapshot } from "../../shared/design";
import type { DesignPresetSummary } from "../../shared/presets";
import { isPageVisible, watchVisibility } from "./visibility";
import { DESIGN_POLL_MS, staleDocumentIds } from "./sync";

export interface DesignDataProps {
  hostId: string;
  projectId: string;
  workspaceId: string;
  activeDesignId: string | null;
  /** Set while a mutation is running so a poll never lands in the middle of it. */
  busyRef: MutableRefObject<boolean>;
}

export interface DesignScopeInput {
  projectId: string;
  workspaceId: string;
}

/** Read side of the studio: snapshot, open document, presets, and the refresh loop. */
export function useDesignData({
  hostId,
  projectId,
  workspaceId,
  activeDesignId,
  busyRef,
}: DesignDataProps) {
  const queryClient = useQueryClient();
  const queryKey = useMemo(
    () => ["amble-design", hostId, projectId, workspaceId],
    [hostId, projectId, workspaceId],
  );
  const scope = useMemo<DesignScopeInput>(
    () => ({ projectId, workspaceId }),
    [projectId, workspaceId],
  );
  const documentKey = useCallback(
    (id: string) => [...queryKey, "document", id] as const,
    [queryKey],
  );

  const list = useRpc(listDesignArtifacts);
  const read = useRpc(readDesignArtifact);
  const listPresets = useRpc(listDesignPresets);
  const getPreset = useRpc(getDesignPreset);

  const snapshotQuery = useQuery({ queryKey, queryFn: () => list(scope) });
  const presetsQuery = useQuery({
    queryKey: ["amble-design-presets", hostId],
    queryFn: () => listPresets(scope),
    staleTime: 5 * 60_000,
  });
  const documentQuery = useQuery({
    queryKey: documentKey(activeDesignId ?? ""),
    queryFn: () => {
      if (!activeDesignId) throw new Error("No design selected.");
      return read({ ...scope, artifactId: activeDesignId });
    },
    enabled: Boolean(activeDesignId),
  });

  const snapshot: DesignSnapshot | undefined = snapshotQuery.data;
  const artifacts = useMemo(() => snapshot?.artifacts ?? [], [snapshot]);

  // A snapshot whose artifact revision moved past a cached document marks that document stale, so
  // the open design and any gallery thumbnail re-read it.
  useEffect(() => {
    if (!snapshot) return;
    const stale = staleDocumentIds(
      snapshot.artifacts,
      (id) => queryClient.getQueryData<DesignDocument>(documentKey(id))?.artifact,
    );
    for (const id of stale) {
      void queryClient.invalidateQueries({ queryKey: documentKey(id), exact: true });
    }
  }, [snapshot, queryClient, documentKey]);

  const refresh = useCallback(() => {
    if (busyRef.current) return;
    if (queryClient.isFetching({ queryKey, exact: true }) > 0) return;
    void queryClient.refetchQueries({ queryKey, exact: true });
  }, [busyRef, queryClient, queryKey]);

  // Poll while the page is visible, refetch on window focus, and stop the timer when hidden or
  // unmounted. This is the only timer the studio owns.
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (!timer) timer = setInterval(refresh, DESIGN_POLL_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const unwatch = watchVisibility((reason) => {
      if (reason === "hidden") {
        stop();
        return;
      }
      start();
      refresh();
    });
    if (isPageVisible()) start();
    return () => {
      stop();
      unwatch();
    };
  }, [refresh]);

  const systems: DesignPresetSummary[] = presetsQuery.data?.systems ?? [];
  const templates = useMemo(
    () => (presetsQuery.data?.templates ?? []).filter((preset) => preset.creatable),
    [presetsQuery.data],
  );

  return {
    queryKey,
    scope,
    documentKey,
    snapshot,
    artifacts,
    snapshotQuery,
    documentQuery,
    document: documentQuery.data as DesignDocument | undefined,
    systems,
    templates,
    presetsQuery,
    read,
    getPreset,
    refresh,
  };
}

export type DesignData = ReturnType<typeof useDesignData>;
