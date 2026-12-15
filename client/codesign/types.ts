/**
 * What the Open CoDesign interface needs from Amble. The panel implements it with its RPC hooks,
 * and tests implement it in memory.
 */
export type DesignRpc = (operation: string, input: Record<string, unknown>) => Promise<unknown>;

export interface SeamBackend {
  scope: { projectId: string; workspaceId: string };
  workspaceName: string;
  rpc: DesignRpc;
  starterHtml: string;
  /** The computer's language tag, such as `es-MX`. */
  language: string;
  exportDesign(format: string, designId: string, html: string): Promise<void>;
  openExternal(url: string): void;
  /** Lets the person choose files; empty when they cancel. */
  pickFiles(kind?: "any"): Promise<{ name: string; dataBase64: string }[]>;
  /** Saves a text file where the browser keeps downloads. */
  saveText(filename: string, content: string): void;
}
