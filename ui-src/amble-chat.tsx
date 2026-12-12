// Takes the place of upstream's chat sidebar: the conversation is one of this workspace's Amble
// agents. Upstream's models, providers and generation loop are not used.
import { useCallback, useEffect, useState } from "react";
import type { AgentBridge, AgentChoice, ChatSnapshot } from "../client/codesign/types";
import { useCodesignStore } from "../upstream/apps/desktop/src/renderer/src/store";

/** Set by the preview before this module runs. */
const bridge = () => (window as unknown as { codesignAmble: AgentBridge }).codesignAmble;

const chosen: { id: string | null } = { id: null };

export async function sendToAgent(text: string): Promise<void> {
  const amble = bridge();
  const agents = await amble.list();
  const agent = agents.find((item) => item.id === chosen.id) ?? agents[0];
  if (!agent) throw new Error("Start an Amble agent in this workspace first.");
  const state = useCodesignStore.getState();
  const design = state.designs.find((item) => item.id === state.currentDesignId);
  const context = design
    ? `(Amble Design: work on the design "${design.name}", artifact id "${design.id}". Use the Amble Design tools.)\n\n`
    : "";
  await amble.send(agent.id, context + text);
}

/** Keeps the chosen agent while it exists, otherwise falls back to the first. */
function keptAgent(list: AgentChoice[], current: string | null): string | null {
  return list.some((item) => item.id === current) ? current : (list[0]?.id ?? null);
}

export function Sidebar({ prefillPrompt }: { prefillPrompt: { id: number; text: string } | null }) {
  const amble = bridge();
  const [agents, setAgents] = useState<AgentChoice[]>([]);
  const [agentId, setAgentId] = useState<string | null>(chosen.id);
  const [chat, setChat] = useState<ChatSnapshot | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  const fail = (cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause));

  useEffect(() => {
    if (prefillPrompt) setDraft(prefillPrompt.text);
  }, [prefillPrompt]);

  useEffect(() => {
    let live = true;
    const show = (list: AgentChoice[]) => {
      if (!live) return;
      setAgents(list);
      setAgentId((current) => keptAgent(list, current));
    };
    const load = async () => {
      try {
        show(await amble.list());
      } catch (cause) {
        fail(cause);
      }
    };
    void load();
    const timer = setInterval(load, 5000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [amble]);

  const refresh = useCallback(() => {
    if (agentId) void amble.read(agentId).then(setChat, fail);
  }, [amble, agentId]);

  useEffect(() => {
    chosen.id = agentId;
    setChat(null);
    if (!agentId) return;
    refresh();
    return amble.subscribe(agentId, refresh);
  }, [amble, agentId, refresh]);

  const send = async () => {
    const text = draft.trim();
    if (!text) return;
    setError(null);
    try {
      await sendToAgent(text);
      setDraft("");
      refresh();
    } catch (cause) {
      fail(cause);
    }
  };

  return (
    <aside className="codesign-chat-sidebar flex h-full min-h-0 flex-col" aria-label="Amble agent">
      <div className="shrink-0 px-[var(--space-3)] pb-[var(--space-2)]">
        <select
          aria-label="Amble agent"
          className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-[var(--space-2)] h-[var(--size-control-sm)] text-[var(--text-sm)]"
          value={agentId ?? ""}
          onChange={(event) => setAgentId(event.target.value || null)}
        >
          {agents.length === 0 ? <option value="">No agent in this workspace</option> : null}
          {agents.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {agent.title}
            </option>
          ))}
        </select>
      </div>
      <div className="codesign-scroll-area min-h-0 flex-1 overflow-y-auto px-[var(--space-3)] flex flex-col gap-[var(--space-3)] select-text">
        {agents.length === 0 ? (
          <p className="text-[var(--text-sm)] text-[var(--color-text-muted)]">
            Start an agent in this workspace in Amble, then ask it for a design here.
          </p>
        ) : null}
        {chat?.entries.map((entry) => (
          <div
            key={entry.key}
            className={
              entry.role === "user"
                ? "self-end max-w-[85%] rounded-[var(--radius-lg)] bg-[var(--color-surface-active)] px-[var(--space-3)] py-[var(--space-2)] text-[var(--text-sm)] whitespace-pre-wrap"
                : entry.role === "tool"
                  ? "text-[var(--text-xs)] text-[var(--color-text-muted)] font-[var(--font-mono)]"
                  : entry.role === "error"
                    ? "text-[var(--text-sm)] text-[var(--color-error)]"
                    : "text-[var(--text-sm)] whitespace-pre-wrap [overflow-wrap:anywhere]"
            }
          >
            {entry.text}
            {entry.status ? ` · ${entry.status}` : ""}
          </div>
        ))}
        {chat?.permissions.map((permission) => (
          <div
            key={permission.id}
            className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-[var(--space-3)] text-[var(--text-sm)]"
          >
            <strong>{permission.title}</strong>
            <p className="text-[var(--color-text-secondary)] [overflow-wrap:anywhere]">
              {permission.description}
            </p>
            <div className="flex gap-[var(--space-2)]">
              {[true, false].map((allow) => (
                <button
                  key={String(allow)}
                  type="button"
                  className="rounded-[var(--radius-md)] border border-[var(--color-border)] px-[var(--space-3)] h-[var(--size-control-sm)]"
                  onClick={() =>
                    agentId && amble.respond(agentId, permission.id, allow).then(refresh, fail)
                  }
                >
                  {allow ? "Allow" : "Deny"}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {error ? (
        <p
          role="alert"
          className="px-[var(--space-3)] text-[var(--text-xs)] text-[var(--color-error)]"
        >
          {error}
        </p>
      ) : null}
      <div className="shrink-0 p-[var(--space-3)]">
        <div className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-[var(--space-2)]">
          <textarea
            aria-label="Message the agent"
            className="codesign-prompt-textarea w-full resize-none text-[var(--text-sm)]"
            rows={3}
            placeholder="Describe what to design…"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              void send();
            }}
          />
          <div className="flex justify-end gap-[var(--space-2)]">
            {chat?.running && agentId ? (
              <button
                type="button"
                className="rounded-[var(--radius-md)] border border-[var(--color-border)] px-[var(--space-3)] h-[var(--size-control-sm)] text-[var(--text-sm)]"
                onClick={() => amble.stop(agentId).then(refresh, fail)}
              >
                Stop
              </button>
            ) : null}
            <button
              type="button"
              disabled={!draft.trim() || !agentId}
              className="rounded-[var(--radius-md)] bg-[var(--color-accent)] text-[var(--color-on-accent)] px-[var(--space-3)] h-[var(--size-control-sm)] text-[var(--text-sm)] disabled:opacity-40"
              onClick={() => void send()}
            >
              Send
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
