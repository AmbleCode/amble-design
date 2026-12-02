import { useRpc } from "@amble/plugin/client";
import { useCallback, useMemo, useState } from "react";
import { adoptDesignVariant, createDesignVariant } from "../../shared/actions";
import { variantGroupOf, type VariantGroup } from "../../shared/variants";
import { t } from "../i18n";
import { useAdoptState } from "../revisions/use-adopt";
import { useStudio } from "../state/studio-context";

export interface VariantsApi {
  group: VariantGroup | null;
  pending: boolean;
  error: string | null;
  /** Branch the open design. The new variant gets a tab and the stage. */
  create(): void;
  /** Make a variant's current content the original's newest revision. */
  adopt(variantId: string): void;
}

/** Variant data and the two mutations for the Variants panel. */
export function useVariants(): VariantsApi {
  const { data, session, actions } = useStudio();
  const adoptState = useAdoptState();
  const createRpc = useRpc(createDesignVariant);
  const adoptRpc = useRpc(adoptDesignVariant);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { snapshot, scope, artifacts, refresh } = data;
  const activeId = session.activeDesignId;
  const { openDesign } = session;
  const { setNotice } = actions;

  const group = useMemo(
    () => (activeId ? variantGroupOf(artifacts, activeId) : null),
    [artifacts, activeId],
  );

  const run = useCallback(
    async (work: () => Promise<void>) => {
      setPending(true);
      setError(null);
      try {
        await work();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        refresh();
      } finally {
        setPending(false);
      }
    },
    [refresh],
  );

  return useMemo<VariantsApi>(
    () => ({
      group,
      pending,
      error,
      create() {
        if (!snapshot || !activeId || pending) return;
        void run(async () => {
          const state = await createRpc({
            ...scope,
            artifactId: activeId,
            expectedRevision: snapshot.revision,
          });
          adoptState(state);
          if (state.document) {
            openDesign(state.document.artifact.id);
            setNotice(t("variants.created", { title: state.document.artifact.title }));
          }
        });
      },
      adopt(variantId) {
        if (!snapshot || pending) return;
        void run(async () => {
          const state = await adoptRpc({
            ...scope,
            artifactId: variantId,
            expectedRevision: snapshot.revision,
          });
          adoptState(state);
          if (state.document) {
            setNotice(
              t("variants.adopted", {
                title: state.document.artifact.title,
                revision: state.document.artifact.revision,
              }),
            );
          }
        });
      },
    }),
    [
      activeId,
      adoptRpc,
      adoptState,
      createRpc,
      error,
      group,
      openDesign,
      pending,
      run,
      scope,
      setNotice,
      snapshot,
    ],
  );
}
