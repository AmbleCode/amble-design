/**
 * `window.codesign` for the Open CoDesign interface, answered by Amble Design's own operations.
 * Anything not listed here belongs to Amble (providers, models, settings, updates, workspaces on
 * disk) and is refused, so the upstream screens cannot reach outside this workspace's designs.
 */
import { assetDataUrl, type DesignAsset, type DesignAssets } from "../../shared/inline-assets";
import { designFileKind } from "../../shared/file-kind";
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

interface DesignFile {
  path: string;
  bytes: number;
  updatedAt: number;
  encoding: "utf8" | "base64";
}
interface Preview {
  mode: "managed-file" | "connected-url" | "external-app" | "none" | null;
  url: string | null;
}

export interface Seam {
  api: Record<string, unknown>;
  /** The design system a design is the editor of, if any. */
  systemFor(designId: string): string | undefined;
  /** The files kept beside a design, as loaded so far. */
  assets(designId: string): DesignAssets;
  assetUrl(designId: string, path: string): string | undefined;
  /** Reads the project once and tells the interface when an agent or another client changed it. */
  poll(): Promise<void>;
}

export function createSeam(backend: SeamBackend): Seam {
  const { scope, rpc } = backend;
  const listeners = new Set<(event: { schemaVersion: 1; designId: string }) => void>();
  let seen = new Map<string, number>();
  const loaded = new Map<string, { signature: string; assets: Map<string, DesignAsset> }>();
  const previews = new Map<string, Preview>();

  async function listing(): Promise<Listing> {
    return (await rpc("list_design_artifacts", { ...scope })) as Listing;
  }
  async function read(artifactId: string): Promise<Doc> {
    return (await rpc("read_design_artifact", { ...scope, artifactId })) as Doc;
  }
  async function listFiles(artifactId: string): Promise<DesignFile[]> {
    return ((await rpc("list_design_files", { ...scope, artifactId })) as { files: DesignFile[] })
      .files;
  }
  async function readAsset(artifactId: string, path: string): Promise<DesignAsset> {
    return (await rpc("read_design_file", { ...scope, artifactId, path })) as DesignAsset;
  }
  /** Fetches what changed, so preview documents can be written without waiting. True on a change. */
  async function loadFiles(artifactId: string): Promise<boolean> {
    const files = await listFiles(artifactId);
    const signature = files
      .map((entry) => `${entry.path}:${entry.updatedAt}:${entry.bytes}`)
      .join("|");
    const known = loaded.get(artifactId);
    if (known?.signature === signature) return false;
    const assets = new Map<string, DesignAsset>();
    for (const entry of files) {
      const asset = await readAsset(artifactId, entry.path);
      assets.set(entry.path, { content: asset.content, encoding: asset.encoding });
    }
    loaded.set(artifactId, { signature, assets });
    return true;
  }
  async function preview(artifactId: string): Promise<Preview> {
    const found = (await rpc("get_design_preview", { ...scope, artifactId })) as Preview;
    previews.set(artifactId, found);
    return found;
  }
  function notify(designId: string) {
    for (const listener of listeners) listener({ schemaVersion: 1, designId });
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
      previewMode: previews.get(artifact.id)?.mode ?? null,
      previewUrl: previews.get(artifact.id)?.url ?? null,
      ...(editors.has(artifact.id) ? { designSystemId: editors.get(artifact.id) } : {}),
    };
  }
  async function designById(id: string) {
    const found = (await listing()).artifacts.find((item) => item.id === id);
    if (!found) throw new Error("Design not found");
    await preview(id);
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
  function fileEntry(entry: DesignFile) {
    return {
      path: entry.path,
      kind: designFileKind(entry.path),
      size: entry.bytes,
      updatedAt: iso(entry.updatedAt),
    };
  }
  async function entries(designId: string) {
    const [document, files] = await Promise.all([read(designId), listFiles(designId)]);
    const { content: _content, ...page } = file(document);
    return [page, ...files.map(fileEntry)];
  }
  /** The page, or a file beside it. Binary files have no text; screens show them by address. */
  async function readFile(designId: string, path: string) {
    await loadFiles(designId);
    if (path === ENTRY) return file(await read(designId));
    const found = (await listFiles(designId)).find((entry) => entry.path === path);
    if (!found) throw new Error(`ENOENT: ${path}`);
    const asset = await readAsset(designId, path);
    return { ...fileEntry(found), content: asset.encoding === "utf8" ? asset.content : "" };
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
  interface System {
    id: string;
    name: string;
    description: string;
    builtin: boolean;
    status: "draft" | "ready";
    source: { name: string; url?: string; license?: string; systemId?: string };
    sessionDesignId: string | null;
    thumbnail: string | null;
    issues: string[];
  }
  interface SystemDetail {
    system: System;
    designMd: string;
    previewSource: string;
    fingerprint: string;
  }
  const libraryId = (id: string) => /^(builtin:|[0-9a-f]{8}-[0-9a-f-]{27}$)/u.test(id);
  const row = (entry: System) => ({ schemaVersion: 1 as const, workspacePath: "", ...entry });
  const detail = (found: SystemDetail) => ({
    schemaVersion: 1 as const,
    ...found,
    system: row(found.system),
  });
  /** Designs that mirror a personal system for editing, by design id. */
  const editors = new Map<string, string>();
  async function library(): Promise<System[]> {
    const { systems: found } = (await rpc("list_design_systems", { ...scope })) as {
      systems: System[];
    };
    editors.clear();
    for (const entry of found) {
      if (entry.sessionDesignId) editors.set(entry.sessionDesignId, entry.id);
    }
    return found;
  }
  /** The library, then the systems bundled with the add-on. */
  async function systems() {
    const [found, presets] = await Promise.all([
      library(),
      rpc("list_design_presets", { ...scope, kind: "system" }) as Promise<{
        systems: { id: string; name: string; description?: string; license?: string }[];
      }>,
    ]);
    return [
      ...found.map(row),
      ...presets.systems.map((preset) =>
        row({
          id: preset.id,
          name: preset.name,
          description: preset.description ?? "",
          builtin: true,
          status: "ready",
          source: { name: preset.name, ...(preset.license ? { license: preset.license } : {}) },
          sessionDesignId: null,
          thumbnail: null,
          issues: [],
        }),
      ),
    ];
  }
  async function system(id: string) {
    if (libraryId(id)) {
      return detail((await rpc("read_design_system", { ...scope, id })) as SystemDetail);
    }
    const found = (await systems()).find((item) => item.id === id);
    if (!found) throw new Error("Design system not found");
    const preset = (await rpc("get_design_preset", { ...scope, kind: "system", id })) as {
      files: { path: string; content: string }[];
    };
    const pick = (pattern: RegExp) =>
      preset.files.find((entry) => pattern.test(entry.path))?.content ?? "";
    return {
      system: found,
      designMd: pick(/DESIGN\.md$/u),
      previewSource: pick(/(kit|components)\.html$/u),
      fingerprint: id,
    };
  }
  async function changed(operation: string, input: Record<string, unknown>) {
    return detail((await rpc(operation, { ...scope, ...input })) as SystemDetail);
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

  /** The element inspector's direct edits, planned by the add-on's server. */
  const sourceEdit = (method: string) => (request: unknown) =>
    rpc("design_source_edit", { ...scope, method, request });

  const groups: Record<string, Record<string, unknown>> = {
    sourceEdits: {
      inspect: sourceEdit("inspect"),
      apply: sourceEdit("apply"),
      applyBatch: sourceEdit("applyBatch"),
      undo: sourceEdit("undo"),
      redo: sourceEdit("redo"),
    },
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
      listDesigns: async () => {
        // A checkout without the built library still lists designs.
        await library().catch(() => []);
        const { artifacts } = await listing();
        await Promise.all(artifacts.map((artifact) => preview(artifact.id)));
        return artifacts.map(design);
      },
      getDesign: designById,
      createDesign: async (
        name: string,
        _workspacePath?: string | null,
        demoInputId?: string,
        designSystemId?: string,
      ) => {
        if (designSystemId !== undefined && !libraryId(designSystemId)) {
          // A bundled preset is copied into the library first, then applied like any other.
          const found = await changed("fork_design_system", { id: designSystemId });
          await changed("validate_design_system", { id: found.system.id });
          designSystemId = found.system.id;
        }
        const made = created(
          await mutate("create_design_artifact", {
            title: name,
            kind: "page",
            html: backend.starterHtml,
          }),
        );
        if (designSystemId !== undefined) {
          await rpc("apply_design_system", { ...scope, id: designSystemId, artifactId: made.id });
          await loadFiles(made.id);
        }
        if (demoInputId !== undefined) {
          await rpc("seed_design_demo", { ...scope, artifactId: made.id, demoId: demoInputId });
          await loadFiles(made.id);
        }
        return made;
      },
      updatePreview: async (designId: string, mode: Preview["mode"], url: string | null) => {
        await rpc("set_design_preview", { ...scope, artifactId: designId, mode, url });
        return designById(designId);
      },
      detectPreview: async (designId: string) => {
        const { candidates } = (await rpc("detect_design_preview", {
          ...scope,
          artifactId: designId,
        })) as { candidates: { url: string }[] };
        return {
          schemaVersion: 1 as const,
          found: candidates.length > 0,
          url: candidates[0]?.url ?? null,
          candidates: candidates.map(({ url }) => ({ url, status: "reachable" as const })),
          message: candidates.length
            ? "Found a development server on the computer running Amble."
            : "No development server answered. Start it, or ask your agent to, then try again.",
        };
      },
      pickWorkspaceFolder: async () => null,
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
      list: entries,
      listDir: async (designId: string, directory = "") => {
        const prefix = directory && directory !== "." ? `${directory.replace(/\/+$/u, "")}/` : "";
        const seenNames = new Map<string, Record<string, unknown>>();
        for (const entry of await entries(designId)) {
          if (!entry.path.startsWith(prefix)) continue;
          const [name, ...rest] = entry.path.slice(prefix.length).split("/");
          if (!name) continue;
          seenNames.set(
            name,
            rest.length
              ? {
                  path: `${prefix}${name}`,
                  name,
                  type: "directory" as const,
                  updatedAt: entry.updatedAt,
                }
              : { ...entry, name, type: "file" as const },
          );
        }
        return [...seenNames.values()];
      },
      read: readFile,
      write: async (
        designId: string,
        path: string,
        content: string,
        options?: { expectedContent: string },
      ) => {
        const current = await readFile(designId, path).catch((cause: Error) => {
          if (path !== ENTRY && cause.message.startsWith("ENOENT")) return null;
          throw cause;
        });
        if (options && current?.content !== options.expectedContent) {
          throw new Error("The file changed since it was read. Reload it and try again.");
        }
        if (path === ENTRY) {
          await mutate("update_design_artifact", { artifactId: designId, html: content });
        } else {
          await rpc("write_design_file", { ...scope, artifactId: designId, path, content });
        }
        return readFile(designId, path);
      },
      preview: (designId: string, path: string) =>
        rpc("preview_design_file", { ...scope, artifactId: designId, path }),
      thumbnail: async (_designId: string, path: string) => ({
        schemaVersion: 1 as const,
        path,
        thumbnailDataUrl: null,
      }),
      importToWorkspace: async (input: {
        designId: string;
        source: string;
        blobs?: { name?: string; dataBase64: string; mediaType?: string }[];
        files?: { name?: string; dataBase64?: string; mediaType?: string }[];
      }) => {
        const taken = new Set((await listFiles(input.designId)).map((entry) => entry.path));
        const imported = [];
        for (const item of [...(input.blobs ?? []), ...(input.files ?? [])]) {
          if (!item.dataBase64) throw new Error("Drop the file itself to add it to this design.");
          const base = (item.name ?? "file")
            .replace(/[^\p{L}\p{N}_ .@()-]/gu, "-")
            .replace(/^[^\p{L}\p{N}_]+/u, "");
          const dot = base.lastIndexOf(".");
          const stem = (dot > 0 ? base.slice(0, dot) : base) || "file";
          const suffix = dot > 0 ? base.slice(dot) : "";
          let path = `assets/${stem}${suffix}`;
          for (let n = 2; taken.has(path); n += 1) path = `assets/${stem} (${n})${suffix}`;
          taken.add(path);
          const written = (await rpc("write_design_file", {
            ...scope,
            artifactId: input.designId,
            path,
            content: item.dataBase64,
            encoding: "base64",
          })) as DesignFile;
          imported.push({
            path,
            absolutePath: path,
            name: path.slice("assets/".length),
            size: written.bytes,
            mediaType: item.mediaType ?? "application/octet-stream",
            kind: designFileKind(path),
            source: input.source,
          });
        }
        await loadFiles(input.designId);
        notify(input.designId);
        return imported;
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
        (await commentRows(designId)).filter((comment) => comment.status === "pending"),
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
        const added = rows.find((comment) => comment.id === state.commentId);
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
        return (await commentRows(designId)).find((comment) => comment.id === id) ?? null;
      },
      remove: async (designId: string, id: string) => {
        await mutateComment("delete_design_comment", designId, { commentId: id });
        return { removed: true };
      },
    },
    designSystems: {
      list: systems,
      get: system,
      create: (name: string, description?: string) =>
        changed("create_design_system", { name, ...(description ? { description } : {}) }),
      fork: (id: string, name?: string) =>
        changed("fork_design_system", { id, ...(name ? { name } : {}) }),
      edit: async (id: string) => {
        const { artifactId } = (await rpc("open_design_system_editor", { ...scope, id })) as {
          artifactId: string;
        };
        await library();
        return designById(artifactId);
      },
      validate: (id: string) =>
        changed("validate_design_system", { id }).then(
          ({
            renderChecked: _checked,
            ...found
          }: ReturnType<typeof detail> & { renderChecked?: boolean }) => found,
        ),
      update: (id: string, name: string, description: string) =>
        changed("update_design_system", { id, name, description }),
      /** From a design's DESIGN.md, or from files the person picks. */
      import: async (designId?: string) => {
        if (designId !== undefined) {
          return changed("import_design_system", { artifactId: designId });
        }
        const picked = await backend.pickFiles();
        if (!picked.length) return null;
        const main =
          picked.find((upload) => /^design\.md$/iu.test(upload.name)) ??
          picked.find((upload) => /\.(md|markdown)$/iu.test(upload.name));
        if (!main) throw new Error("Choose a DESIGN.md file, with any images or fonts it uses.");
        const decode = (value: string) =>
          new TextDecoder().decode(Uint8Array.from(atob(value), (c) => c.charCodeAt(0)));
        return changed("import_design_system", {
          designMd: decode(main.dataBase64),
          assets: picked
            .filter((upload) => upload !== main)
            .map((upload) => ({ path: upload.name, content: upload.dataBase64 })),
        });
      },
      remove: async (id: string) => {
        await rpc("delete_design_system", { ...scope, id });
      },
      export: async (id: string) => {
        const { filename, content } = (await rpc("export_design_system", { ...scope, id })) as {
          filename: string;
          content: string;
        };
        backend.saveText(filename, content);
        return filename;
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
      // An editable deck is written by a different path; never hand over pictures in its place.
      const format =
        payload.format === "pptx" && payload.renderMode === "native"
          ? "pptx-editable"
          : payload.format;
      await backend.exportDesign(format, payload.designId, payload.artifactSource);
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
    systemFor: (designId) => editors.get(designId),
    assets: (designId) => loaded.get(designId)?.assets ?? new Map(),
    assetUrl(designId, path) {
      const asset = loaded.get(designId)?.assets.get(path);
      return asset ? assetDataUrl(path, asset) : undefined;
    },
    async poll() {
      const next = await listing();
      const revised = next.artifacts.filter(
        (item) => seen.size > 0 && seen.get(item.id) !== item.revision,
      );
      seen = new Map(next.artifacts.map((item) => [item.id, item.revision]));
      const touched = new Set(revised.map((item) => item.id));
      // Files do not move the project revision, so the designs on screen are compared directly.
      for (const id of loaded.keys()) {
        if (!seen.has(id)) loaded.delete(id);
        else if (await loadFiles(id)) touched.add(id);
      }
      for (const id of touched) notify(id);
    },
  };
}
