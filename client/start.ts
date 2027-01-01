/** `/amble-design [brief]` in an agent chat: opens Design beside it and drafts the request. */
import type { PluginAgentCommandContext } from "@amble/plugin/client";
import { designRequest } from "../shared/review-request";
import { showDesign } from "./open";

export const COMMAND_NAME = "amble-design";

export async function startFromChat(
  context: PluginAgentCommandContext & { args: string },
  copy: (text: string) => Promise<unknown>,
): Promise<void> {
  const { agent, workspace, workspaceLayout, composers } = context;
  const brief = context.args.trim();
  const composer = brief ? composers({ agentId: agent.id })[0] : undefined;
  const request = brief
    ? designRequest(
        { projectId: workspace.projectId ?? "", workspaceId: workspace.id },
        null,
        `Create a new design in Amble Design:\n\n${brief}`,
      )
    : "";
  // Drafted, never sent: the person reads it and presses send.
  composer?.setPrompt(request);
  if (brief && !composer) await copy(request);
  // COMPAT(workspaceLayout): apps without it have no panes to open into.
  if (workspaceLayout) showDesign(workspaceLayout, agent.id, { chatInFront: Boolean(brief) });
  // On a narrow screen the design covers the chat; bring the chat and its draft back.
  await composer?.focus().catch(() => {});
}
