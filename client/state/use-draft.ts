import { useCallback, useEffect, useMemo, useState } from "react";
import type { DesignDocument } from "../../shared/design";
import {
  cleanDraft,
  draftKey,
  draftStore,
  editDraft,
  keepDraft,
  reconcileDraft,
  reloadDraft,
  type DraftState,
} from "./draft";

const EMPTY: DraftState = cleanDraft("");

export interface DraftApi {
  value: string;
  /** The person has unsaved edits relative to the stored document. */
  dirty: boolean;
  /** An agent changed the stored document while the draft was dirty. */
  incoming: boolean;
  edit(value: string): void;
  /** Discard the draft and show the changed document. */
  reload(): void;
  /** Keep the draft; saving then replaces the agent's version. */
  keepMine(): void;
  /** Called after the person's own mutation: the stored document is the new truth. */
  resetTo(artifactId: string, html: string): void;
}

/** The editable source for the open design, reconciled with the stored document. */
export function useDraft(
  scope: { hostId: string; projectId: string; workspaceId: string },
  activeId: string | null,
  document: DesignDocument | undefined,
): DraftApi {
  const { hostId, projectId, workspaceId } = scope;
  const keyFor = useCallback(
    (id: string) => draftKey(hostId, projectId, workspaceId, id),
    [hostId, projectId, workspaceId],
  );
  const activeKey = activeId ? keyFor(activeId) : null;
  const [state, setState] = useState<{ key: string | null; draft: DraftState }>({
    key: null,
    draft: EMPTY,
  });

  useEffect(() => {
    if (!document || !activeKey || document.artifact.id !== activeId) {
      setState({ key: null, draft: EMPTY });
      return;
    }
    setState((previous) => {
      const base = previous.key === activeKey ? previous.draft : draftStore.get(activeKey);
      const draft = reconcileDraft(base, document.html);
      if (draft.value !== draft.base) draftStore.set(activeKey, draft);
      else draftStore.delete(activeKey);
      return { key: activeKey, draft };
    });
  }, [activeId, activeKey, document]);

  const edit = useCallback(
    (value: string) => {
      setState((previous) => {
        if (!previous.key) return previous;
        const draft = editDraft(previous.draft, value);
        draftStore.set(previous.key, draft);
        return { key: previous.key, draft };
      });
    },
    [],
  );
  const reload = useCallback(() => {
    setState((previous) => {
      if (!previous.key) return previous;
      const draft = reloadDraft(previous.draft);
      draftStore.delete(previous.key);
      return { key: previous.key, draft };
    });
  }, []);
  const keepMine = useCallback(() => {
    setState((previous) => {
      if (!previous.key) return previous;
      const draft = keepDraft(previous.draft);
      draftStore.set(previous.key, draft);
      return { key: previous.key, draft };
    });
  }, []);
  const resetTo = useCallback(
    (artifactId: string, html: string) => {
      const key = keyFor(artifactId);
      draftStore.delete(key);
      setState((previous) =>
        previous.key === key ? { key, draft: cleanDraft(html) } : previous,
      );
    },
    [keyFor],
  );

  return useMemo(() => {
    const live = state.key === activeKey && activeKey !== null;
    const value = live ? state.draft.value : (document?.html ?? "");
    return {
      value,
      dirty: Boolean(document) && live && state.draft.value !== document?.html,
      incoming: live && state.draft.incoming !== null,
      edit,
      reload,
      keepMine,
      resetTo,
    };
  }, [state, activeKey, document, edit, reload, keepMine, resetTo]);
}
