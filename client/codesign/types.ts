/**
 * What the Open CoDesign interface needs from Amble. The panel implements it with its RPC and
 * agent hooks; tests implement it in memory.
 */
export type DesignRpc = (operation: string, input: Record<string, unknown>) => Promise<unknown>;

export interface AgentChoice {
  id: string;
  title: string;
  status: string;
}

export interface ChatEntry {
  key: string;
  role: "user" | "assistant" | "tool" | "error";
  text: string;
  status?: string;
}

export interface ChatPermission {
  id: string;
  title: string;
  description: string;
}

export interface ChatSnapshot {
  entries: ChatEntry[];
  permissions: ChatPermission[];
  running: boolean;
}

/** The workspace's Amble agents. Every call goes through the host's own permission checks. */
export interface AgentBridge {
  list(): Promise<AgentChoice[]>;
  read(agentId: string): Promise<ChatSnapshot>;
  subscribe(agentId: string, onChange: () => void): () => void;
  send(agentId: string, text: string): Promise<void>;
  stop(agentId: string): Promise<void>;
  respond(agentId: string, permissionId: string, allow: boolean): Promise<void>;
}

export interface SeamBackend {
  scope: { projectId: string; workspaceId: string };
  workspaceName: string;
  rpc: DesignRpc;
  starterHtml: string;
  /** The computer's language tag, such as `es-MX`. */
  language: string;
  exportDesign(format: string, designId: string, html: string): Promise<void>;
  openExternal(url: string): void;
}
