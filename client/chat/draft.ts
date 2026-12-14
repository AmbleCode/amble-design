/** A request joins whatever is already typed; it never replaces it. */
export function appendRequest(draft: string, request: string): string {
  return draft.trim() ? `${draft.replace(/\s+$/u, "")}\n\n${request}` : request;
}

interface LayoutLike {
  focusedTabId: string | null;
  panes: readonly { activeTabId: string | null }[];
  tabs: readonly { id: string; panelId: string; params: Readonly<Record<string, unknown>> }[];
}

/**
 * The agent whose chat is current in a workspace: the focused chat tab, then a chat showing in any
 * pane, then the most recently active agent. Null when the workspace has no agent.
 */
export function pickChatAgent(
  layout: LayoutLike | null,
  recentAgentIds: readonly string[],
): string | null {
  const shown = [layout?.focusedTabId, ...(layout?.panes.map((pane) => pane.activeTabId) ?? [])];
  for (const tabId of shown) {
    const tab = layout?.tabs.find((candidate) => candidate.id === tabId);
    const agentId = tab?.panelId === "paseo/agent" ? tab.params.agentId : null;
    if (typeof agentId === "string" && recentAgentIds.includes(agentId)) return agentId;
  }
  return recentAgentIds[0] ?? null;
}
