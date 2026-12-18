import type { PluginTheme } from "@amble/plugin";
import { createContext, useContext, useEffect, useMemo, useRef } from "react";
import { useHandoff, type Handoff } from "../chat/handoff";
import { useStudioStyles, type StudioStyles } from "../ui/styles";
import type { UiContextValue } from "../ui/ui-context";
import { useDesignActions, type DesignActions } from "./use-design-actions";
import { useDesignData, type DesignData } from "./use-design-data";
import { useDraft, type DraftApi } from "./use-draft";
import { useSession, type SessionApi } from "./session";

export interface DesignStudioProps {
  theme: PluginTheme;
  layout: { compact: boolean; platform: "ios" | "android" | "web" };
  host: { id: string; label: string };
  workspaceId: string;
  projectId: string;
  workspaceName: string;
}

/**
 * Everything a studio module can reach. Components call useStudio() instead of taking props, so a
 * new toolbar action or side panel needs no change to the modules around it.
 */
export interface StudioApi {
  theme: PluginTheme;
  styles: StudioStyles;
  /** Phone arrangement: the studio or its window is narrow. */
  compact: boolean;
  /** The studio is too low for a bottom sheet under the stage. */
  short: boolean;
  touch: boolean;
  platform: "ios" | "android" | "web";
  host: { id: string; label: string };
  workspaceId: string;
  workspaceName: string;
  /** Snapshot, open document, presets and the refresh loop. */
  data: DesignData;
  /** Unsaved source for the open design. */
  draft: DraftApi;
  /** Tabs, view mode, viewport, zoom, side panel and dialogs. */
  session: SessionApi;
  /** Mutations plus busy, error and notice state. */
  actions: DesignActions;
  /** Puts a request in the workspace chat box, or copies it. */
  handoff: Handoff;
}

export const StudioContext = createContext<StudioApi | null>(null);

export function useStudio(): StudioApi {
  const value = useContext(StudioContext);
  if (!value) throw new Error("LYRE_DESIGN_STUDIO_CONTEXT_MISSING");
  return value;
}

/** Build the studio value. Called once, by the studio shell. */
export function useStudioValue(
  props: DesignStudioProps,
  shape: { short: boolean; touch: boolean },
): StudioApi {
  const { short, touch } = shape;
  const { theme, layout, host, workspaceId, projectId, workspaceName } = props;
  const styles = useStudioStyles(theme);
  const handoff = useHandoff();
  const session = useSession(JSON.stringify([host.id, projectId, workspaceId]));
  const busyRef = useRef(false);
  const data = useDesignData({
    hostId: host.id,
    projectId,
    workspaceId,
    activeDesignId: session.activeDesignId,
    busyRef,
  });
  const { prune } = session;
  const { snapshot, artifacts } = data;
  useEffect(() => {
    // Close tabs for designs that no longer exist, once the first snapshot has arrived.
    if (snapshot) prune(artifacts.map((artifact) => artifact.id));
    // prune only dispatches; its identity changes with every session update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, artifacts]);
  const draft = useDraft(
    { hostId: host.id, projectId, workspaceId },
    session.activeDesignId,
    data.document,
  );
  const actions = useDesignActions({ data, draft, session, busyRef });
  return useMemo(
    () => ({
      theme,
      styles,
      compact: layout.compact,
      short,
      touch,
      platform: layout.platform,
      host,
      workspaceId,
      workspaceName,
      data,
      draft,
      session,
      actions,
      handoff,
    }),
    [
      theme,
      styles,
      layout,
      short,
      touch,
      host,
      workspaceId,
      workspaceName,
      data,
      draft,
      session,
      actions,
      handoff,
    ],
  );
}

export function uiValue(studio: StudioApi): UiContextValue {
  return {
    theme: studio.theme,
    styles: studio.styles,
    compact: studio.compact,
    touch: studio.touch,
    short: studio.short,
    platform: studio.platform,
  };
}
