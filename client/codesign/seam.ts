/**
 * `window.codesign` for the Open CoDesign interface, answered by Amble Design's own operations.
 * Anything not listed here belongs to Amble (providers, models, settings, updates, workspaces on
 * disk) and is refused, so the upstream screens cannot reach outside this workspace's designs.
 */
import type { SeamBackend } from "./types";

const ENTRY = "index.html";

interface Artifact {
  id: string;
  title: string;
  revision: number;
  bytes: number;
  createdAt: number;
  updatedAt: number;
}
interface Listing {
  revision: number;
  artifacts: Artifact[];
}
interface Doc {
  artifact: Artifact;
  html: string;
}
interface State {
  snapshot?: Listing;
  document?: Doc | null;
}
interface Comment {
  id: string;
  text: string;
  status: "open" | "resolved";
  createdAt: number;
  target: null | {
    selector: string;
    tag: string;
    snippet: string;
    rect: { left: number; top: number; width: number; height: number };
  };
}
interface Comments {
  revision: number;
  comments: Comment[];
  commentId?: string;
}

const iso = (time: number) => new Date(time).toISOString();

export class HandledByAmble extends Error {
  constructor(method: string) {
    super(`Amble handles this, so it is not available here (${method}).`);
    this.name = "HandledByAmble";
  }
}

export interface Seam {
  api: Record<string, unknown>;
  /** Reads the project once and tells the interface when an agent or another client changed it. */
  poll(): Promise<void>;
}

export function createSeam(backend: SeamBackend): Seam {
  const { scope, rpc } = backend;
  const listeners = new Set<(event: { schemaVersion: 1; designId: string }) => void>();
  let seen = new Map<string, number>();

  async function listing(): Promise<Listing> {
    return (await rpc("list_design_artifacts", { ...scope })) as Listing;
  }
  async function read(artifactId: string): Promise<Doc> {
    return (await rpc("read_design_artifact", { ...scope, artifactId })) as Doc;
  }
  function design(artifact: Artifact) {
    return {
      schemaVersion: 1 as const,
      id: artifact.id,
      name: artifact.title,
      createdAt: iso(artifact.createdAt),
      updatedAt: iso(artifact.updatedAt),
      thumbnailText: null,
      deletedAt: null,
      workspacePath: backend.workspaceName,
    };
  }
  async function designById(id: string) {
    const found = (await listing()).artifacts.find((item) => item.id === id);
    if (!found) throw new Error("Design not found");
    return design(found);
  }
  /** Runs a mutation against the current project revision. */
  async function mutate(operation: string, input: Record<string, unknown>): Promise<State> {
    const { revision } = await listing();
    return (await rpc(operation, { ...scope, ...input, expectedRevision: revision })) as State;
  }
  function created(state: State) {
    const artifact = state.document?.artifact;
    if (!artifact) throw new Error("The design was not returned");
    return design(artifact);
  }
  function snapshot(document: Doc) {
    return {
      schemaVersion: 1 as const,
      id: `${document.artifact.id}@${document.artifact.revision}`,
      designId: document.artifact.id,
      parentId: null,
      type: document.artifact.revision > 1 ? ("edit" as const) : ("initial" as const),
      prompt: null,
      artifactType: "html" as const,
      artifactSource: document.html,
      createdAt: iso(document.artifact.updatedAt),
    };
  }
  function file(document: Doc) {
    return {
      path: ENTRY,
      kind: "html" as const,
      size: document.artifact.bytes,
      updatedAt: iso(document.artifact.updatedAt),
      content: document.html,
    };
  }
  async function commentState(artifactId: string): Promise<Comments> {
    return (await rpc("list_design_comments", { ...scope, artifactId, status: "all" })) as Comments;
  }
  function commentRow(designId: string, snapshotId: string, comment: Comment) {
    const target = comment.target;
    return {
      schemaVersion: 1 as const,
      id: comment.id,
      designId,
      snapshotId,
      kind: "edit" as const,
      selector: target?.selector ?? "body",
      tag: target?.tag ?? "body",
      outerHTML: target?.snippet ?? "",
      rect: target?.rect ?? { left: 0, top: 0, width: 0, height: 0 },
      text: comment.text,
      status: comment.status === "resolved" ? ("applied" as const) : ("pending" as const),
      createdAt: iso(comment.createdAt),
      appliedInSnapshotId: comment.status === "resolved" ? snapshotId : null,
      scope: target ? ("element" as const) : ("global" as const),
    };
  }
  async function commentRows(designId: string) {
    const [state, document] = await Promise.all([commentState(designId), read(designId)]);
    const snapshotId = snapshot(document).id;
    return state.comments.map((comment) => commentRow(designId, snapshotId, comment));
  }
  async function mutateComment(
    operation: string,
    artifactId: string,
    input: Record<string, unknown>,
  ): Promise<Comments> {
    const { revision } = await commentState(artifactId);
    return (await rpc(operation, {
      ...scope,
      artifactId,
      ...input,
      expectedRevision: revision,
    })) as Comments;
  }
  async function systems() {
    const presets = (await rpc("list_design_presets", { ...scope, kind: "system" })) as {
      systems: { id: string; name: string; description?: string; license?: string }[];
    };
    return presets.systems.map((preset) => ({
      schemaVersion: 1 as const,
      id: preset.id,
      name: preset.name,
      description: preset.description ?? "",
      builtin: true,
      status: "ready" as const,
      source: { name: preset.name, ...(preset.license ? { license: preset.license } : {}) },
      sessionDesignId: null,
      workspacePath: backend.workspaceName,
      thumbnail: null,
      issues: [],
    }));
  }

  // Amble owns updates, memory and the model, so those upstream preferences stay off.
  const preferences = {
    updateChannel: "stable" as "stable" | "beta",
    generationTimeoutSec: 1200,
    checkForUpdatesOnStartup: false,
    dismissedUpdateVersion: "",
    diagnosticsLastReadTs: 0,
    memoryEnabled: false,
    workspaceMemoryAutoUpdate: false,
    userMemoryAutoUpdate: false,
    proxyUrl: "",
    systemNotifications: false,
  };

  const groups: Record<string, Record<string, unknown>> = {
    onboarding: {
      // `hasKey` also makes upstream create a design on first open; only claim it once one exists.
      getState: async () => ({
        hasKey: (await listing()).artifacts.length > 0,
        provider: "amble",
        modelPrimary: null,
        baseUrl: null,
        designSystem: null,
      }),
    },
    // The interface picks its closest translation and falls back to English itself.
    locale: {
      getSystem: async () => backend.language,
      getCurrent: async () => backend.language,
    },
    preferences: {
      get: async () => preferences,
      update: async (patch: Partial<typeof preferences>) => Object.assign(preferences, patch),
    },
    diagnostics: {
      log: async () => {},
      listEvents: async () => ({ schemaVersion: 1 as const, events: [], dbAvailable: true }),
      recordRendererError: async () => ({ schemaVersion: 1 as const, eventId: null }),
      isFingerprintRecentlyReported: async () => ({ schemaVersion: 1 as const, reported: false }),
    },
    snapshots: {
      listDesigns: async () => (await listing()).artifacts.map(design),
      getDesign: designById,
      createDesign: async (name: string) =>
        created(
          await mutate("create_design_artifact", {
            title: name,
            kind: "page",
            html: backend.starterHtml,
          }),
        ),
      renameDesign: async (id: string, name: string) => {
        await mutate("rename_design_artifact", { artifactId: id, title: name });
        return designById(id);
      },
      duplicateDesign: async (id: string, name: string) =>
        created(await mutate("duplicate_design_artifact", { artifactId: id, title: name })),
      softDeleteDesign: async (id: string) => {
        const removed = await designById(id);
        await mutate("delete_design_artifact", { artifactId: id });
        return { ...removed, deletedAt: new Date().toISOString() };
      },
      setThumbnail: designById,
      // Designs live in the Amble workspace, which is open while this screen is.
      checkWorkspaceFolder: async () => ({ exists: true }),
      list: async (designId: string) => [snapshot(await read(designId))],
      get: async (id: string) => snapshot(await read(id.split("@")[0]!)),
      create: async (input: { designId: string; artifactSource: string }) => {
        const current = await read(input.designId);
        if (current.html !== input.artifactSource) {
          await mutate("update_design_artifact", {
            artifactId: input.designId,
            html: input.artifactSource,
          });
        }
        return snapshot(await read(input.designId));
      },
    },
    files: {
      list: async (designId: string) => {
        const { content: _content, ...entry } = file(await read(designId));
        return [entry];
      },
      listDir: async (designId: string) => {
        const { content: _content, ...entry } = file(await read(designId));
        return [{ ...entry, name: ENTRY, type: "file" as const }];
      },
      read: async (designId: string, path: string) => {
        if (path !== ENTRY) throw new Error(`ENOENT: ${path}`);
        return file(await read(designId));
      },
      write: async (
        designId: string,
        path: string,
        content: string,
        options?: { expectedContent: string },
      ) => {
        if (path !== ENTRY) throw new Error(`ENOENT: ${path}`);
        const current = await read(designId);
        if (options && current.html !== options.expectedContent) {
          throw new Error("The design changed since it was read. Reload it and try again.");
        }
        await mutate("update_design_artifact", { artifactId: designId, html: content });
        return file(await read(designId));
      },
      subscribe: async () => ({ ok: true as const }),
      unsubscribe: async () => ({ ok: true as const }),
      onChanged: (listener: (event: { schemaVersion: 1; designId: string }) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    comments: {
      list: commentRows,
      listPendingEdits: async (designId: string) =>
        (await commentRows(designId)).filter((row) => row.status === "pending"),
      add: async (input: {
        designId: string;
        selector: string;
        tag: string;
        outerHTML: string;
        text: string;
        rect: { left: number; top: number; width: number; height: number };
        scope?: string;
      }) => {
        const target =
          input.scope === "global"
            ? null
            : {
                selector: input.selector,
                tag: input.tag.toLowerCase(),
                snippet: input.outerHTML
                  .replace(/<[^>]*>/gu, " ")
                  .trim()
                  .slice(0, 200),
                point: { x: 0.5, y: 0.5 },
                rect: {
                  left: input.rect.left,
                  top: input.rect.top,
                  width: Math.max(0, input.rect.width),
                  height: Math.max(0, input.rect.height),
                },
              };
        const state = await mutateComment("add_design_comment", input.designId, {
          text: input.text,
          target,
        });
        const rows = await commentRows(input.designId);
        const added = rows.find((row) => row.id === state.commentId);
        if (!added) throw new Error("The comment was not returned");
        return added;
      },
      update: async (designId: string, id: string, patch: { text?: string; status?: string }) => {
        if (patch.text !== undefined) {
          await mutateComment("update_design_comment", designId, {
            commentId: id,
            text: patch.text,
          });
        }
        if (patch.status !== undefined) {
          await mutateComment("resolve_design_comment", designId, {
            commentId: id,
            resolved: patch.status === "applied",
          });
        }
        return (await commentRows(designId)).find((row) => row.id === id) ?? null;
      },
      remove: async (designId: string, id: string) => {
        await mutateComment("delete_design_comment", designId, { commentId: id });
        return { removed: true };
      },
    },
    designSystems: {
      list: systems,
      get: async (id: string) => {
        const system = (await systems()).find((item) => item.id === id);
        if (!system) throw new Error("Design system not found");
        const preset = (await rpc("get_design_preset", { ...scope, kind: "system", id })) as {
          files: { path: string; content: string }[];
        };
        const pick = (pattern: RegExp) =>
          preset.files.find((entry) => pattern.test(entry.path))?.content ?? "";
        return {
          system,
          designMd: pick(/DESIGN\.md$/u),
          previewSource: pick(/(kit|components)\.html$/u),
          fingerprint: id,
        };
      },
    },
    chat: {
      list: async () => [],
      seedFromSnapshots: async () => ({ inserted: 0 }),
      append: async (input: Record<string, unknown>) => ({
        schemaVersion: 1 as const,
        id: 0,
        seq: 0,
        snapshotId: null,
        createdAt: new Date().toISOString(),
        ...input,
      }),
      updateToolStatus: async () => ({ ok: true as const }),
      onAgentEvent: () => () => {},
    },
  };

  const single: Record<string, unknown> = {
    generationStatus: async () => ({ schemaVersion: 1 as const, running: [] }),
    recoverRuns: async () => ({ schemaVersion: 1 as const, events: [] }),
    listActiveMessages: async () => [],
    usageBudget: async () => null,
    export: async (payload: {
      format: string;
      artifactSource: string;
      designId?: string;
      renderMode?: "image" | "native";
    }) => {
      if (!payload.designId) throw new Error("Open a design before exporting.");
      // Amble renders slides as pictures; do not hand that over as an editable deck.
      if (payload.renderMode === "native") {
        throw new Error("Editable PowerPoint is not available in Amble yet. Choose PPTX instead.");
      }
      await backend.exportDesign(payload.format, payload.designId, payload.artifactSource);
      return { status: "saved" as const };
    },
    openExternal: async (url: string) => {
      if (url.startsWith("https://")) backend.openExternal(url);
    },
  };

  // Upstream's effects depend on these objects and functions, so each one must keep its identity:
  // a new one on every read makes a screen reload forever.
  const made = new Map<string, unknown>();
  function once<T>(key: string, make: () => T): T {
    if (!made.has(key)) made.set(key, make());
    return made.get(key) as T;
  }
  const refuse = (method: string) => () => Promise.reject(new HandledByAmble(method));
  const unsubscribed = () => () => {};
  /** Event registrations return an unsubscribe function; everything else is refused. */
  const fallback = (path: string, name: string) =>
    once(path, () => (/^on[A-Z]/u.test(name) ? unsubscribed : refuse(path)));
  const guard = (path: string, group: Record<string, unknown>) =>
    new Proxy(group, {
      get: (target, name) =>
        typeof name !== "string" || name === "then"
          ? undefined
          : (target[name] ?? fallback(`${path}.${name}`, name)),
    });
  /** An unknown namespace, or an unknown top-level call. */
  const unknown = (name: string) =>
    new Proxy(refuse(name), {
      get: (_fn, method) =>
        typeof method !== "string" || method === "then"
          ? undefined
          : fallback(`${name}.${method}`, method),
    });

  const api = new Proxy({} as Record<string, unknown>, {
    get: (_target, name) => {
      if (typeof name !== "string" || name === "then" || name === "ask") return undefined;
      if (name in single) return single[name];
      if (/^on[A-Z]/u.test(name)) return unsubscribed;
      return once(`ns:${name}`, () =>
        name in groups ? guard(name, groups[name]!) : unknown(name),
      );
    },
  });

  return {
    api,
    async poll() {
      const next = await listing();
      const changed = next.artifacts.filter(
        (item) => seen.size > 0 && seen.get(item.id) !== item.revision,
      );
      seen = new Map(next.artifacts.map((item) => [item.id, item.revision]));
      for (const item of changed) {
        for (const listener of listeners) listener({ schemaVersion: 1, designId: item.id });
      }
    },
  };
}
