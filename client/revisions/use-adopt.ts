import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { DesignState } from "../../shared/design";
import { useStudio } from "../state/studio-context";

/**
 * Take a mutation's result as the new truth: the snapshot, the document cache and the draft. The
 * same steps the core save path runs, for the RPCs this stream adds.
 */
export function useAdoptState(): (state: DesignState) => void {
  const { data, draft } = useStudio();
  const queryClient = useQueryClient();
  const { queryKey, documentKey } = data;
  const { resetTo } = draft;
  return useCallback(
    (state: DesignState) => {
      queryClient.setQueryData(queryKey, state.snapshot);
      if (!state.document) return;
      const id = state.document.artifact.id;
      queryClient.setQueryData(documentKey(id), state.document);
      resetTo(id, state.document.html);
    },
    [documentKey, queryClient, queryKey, resetTo],
  );
}
