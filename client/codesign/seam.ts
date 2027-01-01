/**
 * `window.codesign` for the Open CoDesign interface, answered by Amble Design's own operations.
 * Anything not listed here belongs to Amble (providers, models, settings, updates, workspaces on
 * disk) and is refused, so the upstream screens cannot reach outside this workspace's designs.
 */
import type { DesignSystemImportSummary } from "../../shared/actions/design-systems";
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
    sourcePath?: string;
    outerHTML?: string;
    parentOuterHTML?: string;
    videoAnchor?: Record<string, unknown>;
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
  /** True when something the list of designs holds has changed and it must be read again. */
  poll(): Promise<boolean>;
}

export function createSeam(backend: SeamBackend): Seam {
  const { scope, rpc } = backend;
  const listeners = new Set<(event: { schemaVersion: 1; designId: string }) => void>();
  let seen = new Map<string, number>();
  const loaded = new Map<string, { signature: string; assets: Map<string, DesignAsset> }>();
  const previews = new Map<string, Preview>();
  /** Designs the studio has shown, whose preview setting is therefore watched. */
  const opened = new Set<string>();

  interface Question {
    requestId: string;
    artifactId: string;
    questions: unknown[];
    rationale?: string;
  }
  const asked = {
    request: new Set<(event: unknown) => void>(),
    resolved: new Set<(event: unknown) => void>(),
  };
  /** Questions already shown, by id, so a new or a closed one is announced once. */
  let open = new Map<string, { requestId: string; sessionId: string; designId: string }>();
  async function questions() {
    const { requests } = (await rpc("list_design_questions", { ...scope })) as {
      requests?: Question[];
    };
    return (requests ?? []).map((entry) => ({
      requestId: entry.requestId,
      sessionId: entry.artifactId,
      designId: entry.artifactId,
      input: {
        questions: entry.questions,
        ...(entry.rationale ? { rationale: entry.rationale } : {}),
      },
    }));
  }
  async function pollQuestions() {
    const pending = await questions();
    const next = new Map(pending.map((entry) => [entry.requestId, entry]));
    for (const [id, entry] of open) {
      if (next.has(id)) continue;
      const { requestId, sessionId, designId } = entry;
      for (const listener of asked.resolved) {
        listener({ requestId, sessionId, designId, status: "answered" });
      }
    }
    for (const entry of pending) {
      if (!open.has(entry.requestId)) for (const listener of asked.request) listener(entry);
    }
    open = next;
  }
  const subscribe = (set: Set<(event: unknown) => void>) => (listener: (event: unknown) => void) => {
    set.add(listener);
    return () => set.delete(listener);
  };
  interface Diagnostic {
    id: number;
    ts: number;
    level: "info" | "warn" | "error";
    code: string;
    source: string;
    message: string;
    stack?: string;
    count: number;
  }
  async function diagnosticRows() {
    const { events } = (await rpc("list_design_diagnostics", { ...scope })) as {
      events: Diagnostic[];
    };
    return events
      .map(({ source, ...event }) => ({
        ...event,
        schemaVersion: 1 as const,
        scope: source,
        runId: undefined,
        fingerprint: `${event.code}:${source}:${event.id}`,
        transient: false,
        context: undefined,
      }))
      .sort((a, b) => b.ts - a.ts);
  }
  async function record(input: {
    level?: string;
    code?: string;
    scope: string;
    message: string;
    stack?: string;
  }) {
    const level = input.level === "info" || input.level === "warn" ? input.level : "error";
    const { id } = (await rpc("record_design_diagnostic", {
      ...scope,
      level,
      code: (input.code ?? "LOG").slice(0, 100),
      source: input.scope.slice(0, 100),
      message: input.message.slice(0, 2000),
      ...(input.stack ? { stack: input.stack.slice(0, 8000) } : {}),
    })) as { id: number };
    return id;
  }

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
    opened.add(designId);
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
      outerHTML: target?.outerHTML ?? target?.snippet ?? "",
      ...(target?.parentOuterHTML ? { parentOuterHTML: target.parentOuterHTML } : {}),
      ...(target?.sourcePath ? { sourcePath: target.sourcePath } : {}),
      ...(target?.videoAnchor ? { videoAnchor: target.videoAnchor } : {}),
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
    category?: string;
    sampleMode?: "generated" | "custom";
    warnings?: string[];
    importSummary?: DesignSystemImportSummary;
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
  let emptyImport: { directoryName: string; token: string } | null = null;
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
  async function systems(includeLegacyBrandPresets = false) {
    const [found, presets] = await Promise.all([
      library(),
      rpc("list_design_presets", { ...scope, kind: "system" }) as Promise<{
        systems: { id: string; name: string; summary?: string; license?: string }[];
      }>,
    ]);
    const builtins = new Set(found.filter((entry) => entry.builtin).map((entry) => entry.id));
    const visible = includeLegacyBrandPresets
      ? presets.systems
      : presets.systems.filter(
          ({ id }) => !id.startsWith("brand-") || !builtins.has(`builtin:${id.slice(6)}`),
        );
    return [
      ...found.map(row),
      ...visible.map((preset) =>
        row({
          id: preset.id,
          name: preset.name,
          description: preset.summary ?? "",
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
    const found = (await systems(true)).find((item) => item.id === id);
    if (!found) throw new Error("Design system not found");
    // One file per call: DESIGN.md comes by default, the preview by its path.
    const read = async (path?: string) =>
      (await rpc("get_design_preset", {
        ...scope,
        kind: "system",
        id,
        ...(path ? { path } : {}),
      })) as { preset: { files: string[] }; file: { content: string } | null };
    const main = await read();
    const kit = main.preset.files.find((path) => /(^|\/)(kit|components)\.html$/u.test(path));
    return {
      system: found,
      designMd: main.file?.content ?? "",
      previewSource: kit ? ((await read(kit)).file?.content ?? "") : "",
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
    ask: {
      pending: questions,
      history: async () => [],
      onRequest: subscribe(asked.request),
      onResolved: subscribe(asked.resolved),
      onCancelled: () => () => {},
      resolve: async (requestId: string, result: { status: string; answers: unknown[] }) => {
        await rpc("answer_design_question", {
          ...scope,
          requestId,
          status: result.status,
          answers: result.answers,
        });
      },
    },
    memory: {
      get: () => rpc("read_design_memory", { ...scope }),
      save: (kind: "workspace" | "user", content: string) =>
        rpc("write_design_memory", { ...scope, kind, content }),
    },
    // Designs as ordinary files in the project folder, and its own styles.
    project: {
      save: (designId: string) =>
        rpc("save_design_to_project", { ...scope, artifactId: designId }),
      load: async (designId: string) => {
        const { revision } = await listing();
        const result = await rpc("load_design_from_project", {
          ...scope,
          artifactId: designId,
          expectedRevision: revision,
        });
        await loadFiles(designId);
        return result;
      },
      link: (folder: string) =>
        rpc("link_project_design_system", { ...scope, ...(folder ? { folder } : {}) }),
      unlink: () => rpc("unlink_project_design_system", { ...scope }),
    },
    // Kept with the workspace on this computer; nothing is sent anywhere.
    diagnostics: {
      log: async (entry: { level: string; scope: string; message: string; stack?: string }) => {
        if (entry.level !== "info") await record(entry);
      },
      listEvents: async () => ({
        schemaVersion: 1 as const,
        events: await diagnosticRows(),
        dbAvailable: true,
      }),
      recordRendererError: async (input: {
        code: string;
        scope: string;
        message: string;
        stack?: string;
      }) => ({ schemaVersion: 1 as const, eventId: await record(input) }),
      exportDiagnostics: async () => {
        const name = "amble-design-diagnostics.json";
        backend.saveText(name, JSON.stringify(await diagnosticRows(), null, 2));
        return name;
      },
      showItemInFolder: async () => {},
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
        parentOuterHTML?: string;
        sourcePath?: string;
        videoAnchor?: Record<string, unknown>;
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
                outerHTML: input.outerHTML.slice(0, 4000),
                ...(input.parentOuterHTML
                  ? { parentOuterHTML: input.parentOuterHTML.slice(0, 4000) }
                  : {}),
                ...(input.sourcePath ? { sourcePath: input.sourcePath } : {}),
                ...(input.videoAnchor ? { videoAnchor: input.videoAnchor } : {}),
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
      list: () => systems(),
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
      resetSample: (id: string, expectedFingerprint: string) =>
        changed("reset_design_system_sample", { id, expectedFingerprint }),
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
      importDirectory: async () => {
        emptyImport = null;
        const result = (await rpc("import_workspace_design_system", scope)) as
          | { status: "imported"; detail: SystemDetail; summary: DesignSystemImportSummary }
          | { status: "empty"; directoryName: string; summary: DesignSystemImportSummary };
        if (result.status === "imported") return { ...result, detail: detail(result.detail) };
        emptyImport = { directoryName: result.directoryName, token: globalThis.crypto.randomUUID() };
        return { ...result, analysisToken: emptyImport.token };
      },
      analyzeCodebase: async (token: string) => {
        if (!emptyImport || emptyImport.token !== token) throw new Error("Run the workspace scan again.");
        const { directoryName } = emptyImport;
        emptyImport = null;
        const found = await changed("create_design_system", {
          name: `${directoryName} system`.slice(0, 160),
        });
        return {
          systemId: found.system.id,
          prompt: "Read this workspace?s styles and components, then update the open design system with the tokens and patterns the project actually uses.",
          referenceText: "",
        };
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
    /** Files the person picks, kept beside the design. */
    addFiles: async (designId: string) => {
      const picked = await backend.pickFiles("any");
      if (!picked.length) return 0;
      const added = await (groups.files!.importToWorkspace as (input: unknown) => Promise<unknown[]>)(
        { designId, source: "composer", blobs: picked },
      );
      return added.length;
    },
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
      const { designId, artifactSource } = payload;
      const notice = await backend.exportDesign(format, designId, artifactSource);
      return { status: "saved" as const, ...notice };
    },
    openExternal: async (url: string) => {
      // Plain HTTP only for a development server on this computer.
      if (/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/iu.test(url)) {
        backend.openExternal(url);
      }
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
      if (typeof name !== "string" || name === "then") return undefined;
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
      await pollQuestions().catch(() => {});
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
      // A preview setting moves no revision and no file, so it is compared on its own. Reading
      // the list again is what takes the new value, so a failed read is noticed next time.
      for (const id of opened) {
        if (!seen.has(id)) opened.delete(id);
        const known = opened.has(id) ? previews.get(id) : undefined;
        if (!known) continue;
        const found = (await rpc("get_design_preview", { ...scope, artifactId: id })) as Preview;
        if (found.mode !== known.mode || found.url !== known.url) return true;
      }
      return false;
    },
  };
}
