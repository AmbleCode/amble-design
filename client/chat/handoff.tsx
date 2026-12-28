import {
  useAgents,
  useComposers,
  useWorkspaceLayout,
  type PluginComposer,
} from "@amble/plugin/client";
import { copyText } from "@amble/plugin/client/react-native";
import { createContext, useCallback, useContext, useMemo } from "react";
import { showDesign, wantDesign } from "../open";
import { appendRequest, pickChatAgent } from "./draft";

/** "sent": the request is in the chat box, unsent. "copied": it is on the clipboard instead. */
export type Delivery = "sent" | "copied";
export type Handoff = (request: string, designId?: string | null) => Promise<Delivery>;

const copy: Handoff = async (request) => {
  await copyText(request);
  return "copied";
};

const HandoffContext = createContext<Handoff>(copy);
export const HandoffProvider = HandoffContext.Provider;

/** How this studio hands a request to the workspace chat. Copies when no provider is mounted. */
export function useHandoff(): Handoff {
  return useContext(HandoffContext);
}

/** Hosts without these hooks keep the clipboard. Fixed for the life of the app. */
const CAN_REACH_CHAT = typeof useAgents === "function" && typeof useComposers === "function";

function useNoComposer(_hostId: string, _workspaceId: string): null {
  return null;
}

/** Null on a host without layout access. Fixed for the life of the app. */
const useLayoutHandle =
  typeof useWorkspaceLayout === "function"
    ? (workspaceId: string) => useWorkspaceLayout(workspaceId)
    : (_workspaceId: string) => null;

/** A host without layout access leaves recency to decide. Fixed for the life of the app. */
const useCurrentLayout =
  typeof useWorkspaceLayout === "function"
    ? (workspaceId: string) => useWorkspaceLayout(workspaceId, (state) => state)
    : (_workspaceId: string) => null;

function useChatComposer(
  hostId: string,
  workspaceId: string,
): { composer: PluginComposer; agentId: string } | null {
  const query = useMemo(
    () => ({
      hosts: [hostId],
      where: (agent: { workspaceId: string; background: boolean; parentAgent: unknown }) =>
        agent.workspaceId === workspaceId && !agent.background && agent.parentAgent === null,
      orderBy: ["lastActivityAt", "desc"] as const,
    }),
    [hostId, workspaceId],
  );
  const agents = useAgents(query);
  const layout = useCurrentLayout(workspaceId);
  const agentId = pickChatAgent(
    layout,
    agents.map((agent) => agent.id),
  );
  const composers = useComposers({ agentId: agentId ?? "" });
  const composer = composers[0];
  return agentId === null || !composer ? null : { composer, agentId };
}

const useWorkspaceComposer = CAN_REACH_CHAT ? useChatComposer : useNoComposer;

/**
 * Puts a request in the workspace's current chat box, after any draft, and shows that chat with the
 * design beside it. Nothing is sent. With no agent in the workspace, or an older host, the request
 * is copied.
 */
export function useChatHandoff(hostId: string, workspaceId: string): Handoff {
  const chat = useWorkspaceComposer(hostId, workspaceId);
  const layout = useLayoutHandle(workspaceId);
  return useCallback(
    async (request, designId) => {
      if (!chat) return copy(request);
      const { composer, agentId } = chat;
      composer.setPrompt(appendRequest(composer.prompt, request));
      // The text is in the draft either way; a chat that could not be shown is not a lost request.
      await composer.focus().catch(() => {});
      if (layout) {
        try {
          if (designId) wantDesign(`${hostId}:${workspaceId}`, designId);
          showDesign(layout, agentId, { chatInFront: true });
          // On a narrow screen the design covers the chat; the chat comes back in front.
          await composer.focus();
        } catch {
          // The design stays where it was; the request is already in the chat box.
        }
      }
      return "sent";
    },
    [chat, layout, hostId, workspaceId],
  );
}
