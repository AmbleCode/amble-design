/**
 * Opens the workspace's Design tab beside an agent's chat. The placement follows Design Canvas
 * (MIT, see NOTICE.md). The host leaves a tab that is already open where the person put it, so
 * the placement only decides where a new one goes.
 */
import type {
  PluginTabPlacement,
  PluginWorkspaceLayout,
  PluginWorkspaceLayoutState,
} from "@amble/plugin/client";

export const PANEL_ID = "amble-design";
const CHAT_PANEL_ID = "paseo/agent";

/** The named agent's chat tab, or without a name the chat that is showing now. */
function findChat(state: PluginWorkspaceLayoutState, agentId: string | null) {
  const chats = state.tabs.filter((tab) => tab.panelId === CHAT_PANEL_ID);
  if (agentId !== null) return chats.find((tab) => tab.params.agentId === agentId);
  const shown = [state.focusedTabId, ...state.panes.map((pane) => pane.activeTabId)];
  for (const id of shown) {
    const chat = chats.find((tab) => tab.id === id);
    if (chat) return chat;
  }
  return undefined;
}

/** Another main pane when there is one, else a new pane to the right of the chat. */
export function besideChat(
  state: PluginWorkspaceLayoutState,
  agentId: string | null,
): PluginTabPlacement {
  const main = state.panes.filter((pane) => pane.kind === "main");
  const chatPaneId = findChat(state, agentId)?.paneId ?? state.focusedPaneId;
  const chatPane = main.find((pane) => pane.id === chatPaneId);
  if (!chatPane) return { type: "focused" };
  const other = main.find((pane) => pane.id !== chatPane.id);
  return other
    ? { type: "pane", paneId: other.id }
    : { type: "split", paneId: chatPane.id, side: "right" };
}

/** `chatInFront` is for a drafted request: the person has to be able to read and send it. */
export function showDesign(
  layout: PluginWorkspaceLayout,
  agentId: string | null,
  { chatInFront = false } = {},
): void {
  layout.open({ panelId: PANEL_ID }, { placement: besideChat(layout.get(), agentId) });
  if (!chatInFront) return;
  // With one pane the design opened over the chat; focusing the input alone does not uncover it.
  const chat = findChat(layout.get(), agentId);
  if (chat) layout.focus(chat.id);
}

/** How long a panel that is still opening may take to pick up the design it was opened for. */
const WANTED_FOR_MS = 15_000;
const wanted = new Map<string, { designId: string; at: number }>();
const listeners = new Map<string, Set<(designId: string) => void>>();

/** Asks the workspace's Design panel, open now or about to open, to show this design. */
export function wantDesign(key: string, designId: string): void {
  wanted.set(key, { designId, at: Date.now() });
  for (const listener of listeners.get(key) ?? []) listener(designId);
}

export function wantedDesign(key: string): string | null {
  const found = wanted.get(key);
  return found && Date.now() - found.at < WANTED_FOR_MS ? found.designId : null;
}

export function listenWantedDesign(key: string, listener: (designId: string) => void): () => void {
  const set = listeners.get(key) ?? new Set();
  set.add(listener);
  listeners.set(key, set);
  return () => {
    set.delete(listener);
    if (set.size === 0) listeners.delete(key);
  };
}
