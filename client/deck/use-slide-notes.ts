import { useRpc } from "@amble/plugin/client";
import { useCallback, useState } from "react";
import { setDesignSlideNotes } from "../../shared/actions";
import { t } from "../i18n";
import { useAdoptState } from "../revisions/use-adopt";
import { useStudio } from "../state/studio-context";

export interface SlideNotesApi {
  pending: boolean;
  error: string | null;
  save(slide: number, notes: string): Promise<boolean>;
}

/** Save one slide's speaker notes through set_design_slide_notes (a new revision). */
export function useSlideNotes(): SlideNotesApi {
  const { data, session, actions } = useStudio();
  const rpc = useRpc(setDesignSlideNotes);
  const adopt = useAdoptState();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const artifactId = session.activeDesignId;
  const { snapshot, scope, refresh } = data;
  const { setNotice } = actions;

  const save = useCallback(
    async (slide: number, notes: string) => {
      if (!artifactId || !snapshot) return false;
      setPending(true);
      setError(null);
      try {
        const state = await rpc({
          ...scope,
          artifactId,
          slide,
          notes,
          expectedRevision: snapshot.revision,
        });
        adopt(state);
        setNotice(t("deck.notes.saved", { slide: slide + 1 }));
        return true;
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        refresh();
        return false;
      } finally {
        setPending(false);
      }
    },
    [adopt, artifactId, refresh, rpc, scope, setNotice, snapshot],
  );

  return { pending, error, save };
}
