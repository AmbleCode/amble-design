import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { z } from "zod";
import {
  DESIGN_MAX_ARTIFACTS,
  DESIGN_MAX_DOCUMENT_BYTES,
  DESIGN_MAX_HISTORY,
  DESIGN_MAX_TITLE,
  DESIGN_RETAINED_REVISIONS,
  designArtifactSchema,
  designByteLength,
  designSlug,
  sortDesignArtifacts,
  withDesignOrder,
  type DesignArtifact,
  type DesignDocument,
  type DesignKind,
  type DesignRevisionDocument,
  type DesignRevisionInfo,
  type DesignRevisionList,
  type DesignSnapshot,
  type DesignState,
} from "../shared/design";
import { parseArtifactMarkup } from "../shared/artifact-markup";

export interface DesignScope {
  projectId: string;
  workspaceId: string;
}

export interface CreateDesignInput {
  title: string;
  kind: DesignKind;
  html: string;
  expectedRevision: number;
}

export interface UpdateDesignInput {
  artifactId: string;
  html: string;
  expectedRevision: number;
}

export interface RenameDesignInput {
  artifactId: string;
  title: string;
  expectedRevision: number;
}

export interface RemoveDesignInput {
  artifactId: string;
  expectedRevision: number;
}

export interface HistoryInput {
  artifactId: string | null;
  expectedRevision: number;
}

export interface ImportMarkupInput {
  markup: string;
  artifactId: string | null;
  expectedRevision: number;
}

export interface RestoreRevisionInput {
  artifactId: string;
  /** The stored artifact revision whose content becomes the new current revision. */
  revision: number;
  expectedRevision: number;
}

export interface DuplicateDesignInput {
  artifactId: string;
  title?: string;
  expectedRevision: number;
  /** Mark the copy as a variant of the source (or of the source's original when it is one). */
  variant?: boolean;
}

export interface ReorderDesignsInput {
  /** Desired order, first to last. Designs not listed keep their order after these. */
  artifactIds: string[];
  expectedRevision: number;
}

export interface ImportedDesign {
  artifactId: string;
  title: string;
  action: "created" | "updated";
}

export interface ImportMarkupResult {
  state: DesignState;
  imported: ImportedDesign[];
  text: string;
}

export interface DesignService {
  snapshot(scope: DesignScope, context: PluginHandlerContext): Promise<DesignSnapshot>;
  read(
    scope: DesignScope,
    context: PluginHandlerContext,
    artifactId: string,
  ): Promise<DesignDocument>;
  create(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: CreateDesignInput,
  ): Promise<DesignState>;
  update(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: UpdateDesignInput,
  ): Promise<DesignState>;
  rename(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: RenameDesignInput,
  ): Promise<DesignState>;
  remove(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: RemoveDesignInput,
  ): Promise<DesignState>;
  undo(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: HistoryInput,
  ): Promise<DesignState>;
  redo(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: HistoryInput,
  ): Promise<DesignState>;
  importMarkup(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: ImportMarkupInput,
  ): Promise<ImportMarkupResult>;
  listRevisions(
    scope: DesignScope,
    context: PluginHandlerContext,
    artifactId: string,
  ): Promise<DesignRevisionList>;
  readRevision(
    scope: DesignScope,
    context: PluginHandlerContext,
    artifactId: string,
    revision: number,
  ): Promise<DesignRevisionDocument>;
  /** Copy an older revision forward as a new revision. History is never rewritten. */
  restoreRevision(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: RestoreRevisionInput,
  ): Promise<DesignState>;
  duplicate(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: DuplicateDesignInput,
  ): Promise<DesignState>;
  reorder(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: ReorderDesignsInput,
  ): Promise<DesignState>;
}

interface DesignIndex {
  version: 1;
  revision: number;
  artifacts: DesignArtifact[];
  history: { cursor: number; states: DesignArtifact[][] };
}

const designIndexSchema = z
  .strictObject({
    version: z.literal(1),
    revision: z.number().int().min(1),
    artifacts: z.array(designArtifactSchema).max(DESIGN_MAX_ARTIFACTS),
    history: z
      .strictObject({
        cursor: z.number().int().min(0),
        states: z
          .array(z.array(designArtifactSchema).max(DESIGN_MAX_ARTIFACTS))
          .min(1)
          .max(DESIGN_MAX_HISTORY + 1),
      })
      .strict(),
  })
  .strict();

const REVISION_FILE = /^(\d+)\.html$/u;
const REVISION_META_FILE = "revisions.json";

type RevisionSource = NonNullable<DesignRevisionInfo["source"]>;

interface RevisionMeta {
  at: number;
  source?: RevisionSource;
  from?: number;
}

const revisionMetaSchema = z.record(
  z.string().regex(/^\d+$/u),
  z.strictObject({
    at: z.number().int().min(0),
    source: z.enum(["create", "edit", "restore", "import", "duplicate"]).optional(),
    from: z.number().int().min(1).optional(),
  }),
);

function fail(code: string, detail: string): never {
  throw new Error(`${code}: ${detail}`);
}

function emptyIndex(): DesignIndex {
  return { version: 1, revision: 1, artifacts: [], history: { cursor: 0, states: [[]] } };
}

function cloneArtifacts(artifacts: readonly DesignArtifact[]): DesignArtifact[] {
  return artifacts.map((artifact) => ({ ...artifact }));
}

function segment(value: string): string {
  if (!value || value === "." || value === "..") {
    fail("LYRE_DESIGN_SCOPE_DENIED", "Select an active workspace in this project.");
  }
  const encoded = encodeURIComponent(value);
  if (encoded.length > 180 || encoded.includes("/")) {
    fail("LYRE_DESIGN_SCOPE_DENIED", "Select an active workspace in this project.");
  }
  return encoded;
}

function normalizeTitle(value: string): string {
  const title = value.trim().replace(/\s+/gu, " ");
  if (!title || title.length > DESIGN_MAX_TITLE) {
    fail("LYRE_DESIGN_TITLE_INVALID", "Use a title between 1 and 120 characters.");
  }
  return title;
}

/** `Title copy` or `Title variant`, shortened so the result still fits a title. */
function titleWithSuffix(title: string, suffix: string): string {
  const room = DESIGN_MAX_TITLE - suffix.length - 1;
  return `${title.length > room ? title.slice(0, room) : title} ${suffix}`;
}

function inferKind(title: string, artifactType: string): DesignKind {
  const value = `${title} ${artifactType}`.toLowerCase();
  if (/(deck|slide|presentation)/u.test(value)) return "deck";
  if (/(one[- ]?pager|memo|brief|sheet)/u.test(value)) return "one-pager";
  if (/(kit|component|system)/u.test(value)) return "ui-kit";
  return "page";
}

function documentBytes(html: string): number {
  const bytes = designByteLength(html);
  if (bytes > DESIGN_MAX_DOCUMENT_BYTES) {
    fail(
      "LYRE_DESIGN_DOCUMENT_TOO_LARGE",
      `Design documents are limited to ${DESIGN_MAX_DOCUMENT_BYTES} bytes.`,
    );
  }
  return bytes;
}

async function writeAtomic(file: string, contents: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  await writeFile(temporary, contents, "utf8");
  await rename(temporary, file);
}

async function fileExists(file: string): Promise<boolean> {
  const info = await stat(file).catch(() => null);
  return info?.isFile() ?? false;
}

interface MarkupEntry {
  identifier: string;
  type: string;
  title: string;
  content: string;
}

export function createDesignService(options: {
  dataDirectory: string;
  now?: () => number;
}): DesignService {
  const dataDirectory = options.dataDirectory;
  const now = options.now ?? (() => Date.now());
  let queue: Promise<unknown> = Promise.resolve();

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const run = queue.then(operation, operation);
    queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  function scopeDirectory(scope: DesignScope): string {
    return path.join(dataDirectory, segment(scope.projectId), segment(scope.workspaceId));
  }

  function artifactDirectory(directory: string, artifactId: string): string {
    return path.join(directory, "artifacts", artifactId);
  }

  function revisionFile(directory: string, artifactId: string, revision: number): string {
    return path.join(artifactDirectory(directory, artifactId), `${revision}.html`);
  }

  async function assertSelected(scope: DesignScope, context: PluginHandlerContext): Promise<void> {
    segment(scope.projectId);
    segment(scope.workspaceId);
    const workspace = await context.paseo.workspaces.ref(scope.workspaceId).refresh();
    if (
      !workspace ||
      workspace.id !== scope.workspaceId ||
      workspace.projectId !== scope.projectId ||
      workspace.archivingAt
    ) {
      fail("LYRE_DESIGN_SCOPE_DENIED", "Select an active workspace in this project.");
    }
  }

  async function load(directory: string): Promise<DesignIndex> {
    const file = path.join(directory, "index.json");
    const raw = await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error?.code === "ENOENT") return null;
      throw error;
    });
    if (raw === null) return emptyIndex();
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      fail("LYRE_DESIGN_STORE_INVALID", "The design index cannot be read.");
    }
    const parsed = designIndexSchema.safeParse(value);
    if (!parsed.success || parsed.data.history.cursor >= parsed.data.history.states.length) {
      fail("LYRE_DESIGN_STORE_INVALID", "The design index cannot be read.");
    }
    return parsed.data;
  }

  async function save(directory: string, index: DesignIndex): Promise<void> {
    await writeAtomic(path.join(directory, "index.json"), JSON.stringify(index));
  }

  async function readRevisionMeta(
    directory: string,
    artifactId: string,
  ): Promise<Record<string, RevisionMeta>> {
    // Revision notes are advisory (time and origin). A missing or damaged file never blocks a
    // read; the listing falls back to the revision file's own timestamp.
    const raw = await readFile(
      path.join(artifactDirectory(directory, artifactId), REVISION_META_FILE),
      "utf8",
    ).catch(() => null);
    if (raw === null) return {};
    try {
      const parsed = revisionMetaSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : {};
    } catch {
      return {};
    }
  }

  async function writeRevision(
    directory: string,
    artifactId: string,
    revision: number,
    html: string,
    note?: { source: RevisionSource; from?: number },
  ): Promise<void> {
    const file = revisionFile(directory, artifactId, revision);
    await mkdir(path.dirname(file), { recursive: true });
    await writeAtomic(file, html);
    const meta = await readRevisionMeta(directory, artifactId);
    meta[String(revision)] = { at: now(), ...(note ?? {}) };
    await writeAtomic(
      path.join(artifactDirectory(directory, artifactId), REVISION_META_FILE),
      JSON.stringify(meta),
    );
  }

  async function readRevision(
    directory: string,
    artifactId: string,
    revision: number,
  ): Promise<string> {
    return readFile(revisionFile(directory, artifactId, revision), "utf8").catch(() => {
      fail("LYRE_DESIGN_DOCUMENT_MISSING", "The stored design revision is unavailable.");
    });
  }

  async function pruneRevisions(directory: string, artifact: DesignArtifact): Promise<void> {
    const parent = artifactDirectory(directory, artifact.id);
    const names = await readdir(parent).catch(() => [] as string[]);
    const revisions = names
      .map((name) => REVISION_FILE.exec(name))
      .filter((match): match is RegExpExecArray => match !== null)
      .map((match) => Number(match[1]))
      .sort((left, right) => right - left);
    const keep = new Set(revisions.slice(0, DESIGN_RETAINED_REVISIONS));
    keep.add(artifact.revision);
    for (const revision of revisions) {
      if (!keep.has(revision)) {
        await rm(path.join(parent, `${revision}.html`), { force: true });
      }
    }
    const meta = await readRevisionMeta(directory, artifact.id);
    const kept = Object.fromEntries(
      Object.entries(meta).filter(([revision]) => keep.has(Number(revision))),
    );
    if (Object.keys(kept).length !== Object.keys(meta).length) {
      await writeAtomic(path.join(parent, REVISION_META_FILE), JSON.stringify(kept));
    }
  }

  async function describeRevisions(
    directory: string,
    artifact: DesignArtifact,
  ): Promise<DesignRevisionInfo[]> {
    const parent = artifactDirectory(directory, artifact.id);
    const names = await readdir(parent).catch(() => [] as string[]);
    const meta = await readRevisionMeta(directory, artifact.id);
    const infos: DesignRevisionInfo[] = [];
    for (const name of names) {
      const match = REVISION_FILE.exec(name);
      if (!match) continue;
      const revision = Number(match[1]);
      const info = await stat(path.join(parent, name)).catch(() => null);
      if (!info?.isFile()) continue;
      const note = meta[String(revision)];
      infos.push({
        revision,
        at: note?.at ?? Math.max(0, Math.round(info.mtimeMs)),
        bytes: Math.min(info.size, DESIGN_MAX_DOCUMENT_BYTES),
        ...(note?.source ? { source: note.source } : {}),
        ...(note?.from ? { from: note.from } : {}),
        current: revision === artifact.revision,
      });
    }
    return infos.sort((left, right) => right.revision - left.revision);
  }

  function commit(index: DesignIndex, artifacts: readonly DesignArtifact[]): DesignIndex {
    const states = index.history.states.slice(0, index.history.cursor + 1);
    states.push(cloneArtifacts(artifacts));
    let cursor = states.length - 1;
    while (states.length > DESIGN_MAX_HISTORY + 1) {
      states.shift();
      cursor -= 1;
    }
    return {
      version: 1,
      revision: index.revision + 1,
      artifacts: cloneArtifacts(artifacts),
      history: { cursor, states },
    };
  }

  function snapshot(index: DesignIndex): DesignSnapshot {
    return {
      revision: index.revision,
      artifacts: sortDesignArtifacts(index.artifacts),
      canUndo: index.history.cursor > 0,
      canRedo: index.history.cursor < index.history.states.length - 1,
    };
  }

  function state(index: DesignIndex, document: DesignDocument | null): DesignState {
    return { snapshot: snapshot(index), document };
  }

  function conflict(expected: number, actual: number): never {
    fail(
      "LYRE_DESIGN_REVISION_CONFLICT",
      `Expected revision ${expected} but this workspace is at ${actual}. Read the design project again.`,
    );
  }

  function find(index: DesignIndex, artifactId: string): DesignArtifact {
    const artifact = index.artifacts.find((candidate) => candidate.id === artifactId);
    if (!artifact) fail("LYRE_DESIGN_ARTIFACT_NOT_FOUND", "That design no longer exists.");
    return artifact;
  }

  async function focusDocument(
    directory: string,
    artifacts: readonly DesignArtifact[],
    artifactId: string | null,
  ): Promise<DesignDocument | null> {
    if (!artifactId) return null;
    const artifact = artifacts.find((candidate) => candidate.id === artifactId);
    if (!artifact) return null;
    return { artifact, html: await readRevision(directory, artifact.id, artifact.revision) };
  }

  async function restore(
    directory: string,
    index: DesignIndex,
    cursor: number,
    focusId: string | null,
  ): Promise<DesignState> {
    const artifacts = cloneArtifacts(index.history.states[cursor]);
    for (const artifact of artifacts) {
      if (!(await fileExists(revisionFile(directory, artifact.id, artifact.revision)))) {
        fail(
          "LYRE_DESIGN_HISTORY_UNAVAILABLE",
          "A stored revision for this step is no longer available.",
        );
      }
    }
    const next: DesignIndex = {
      version: 1,
      revision: index.revision + 1,
      artifacts,
      history: { cursor, states: index.history.states },
    };
    await save(directory, next);
    return state(next, await focusDocument(directory, artifacts, focusId));
  }

  return {
    async snapshot(scope, context) {
      await assertSelected(scope, context);
      return enqueue(async () => snapshot(await load(scopeDirectory(scope))));
    },

    async read(scope, context, artifactId) {
      await assertSelected(scope, context);
      return enqueue(async () => {
        const directory = scopeDirectory(scope);
        const index = await load(directory);
        const artifact = find(index, artifactId);
        return { artifact, html: await readRevision(directory, artifact.id, artifact.revision) };
      });
    },

    async create(scope, context, input) {
      await assertSelected(scope, context);
      return enqueue(async () => {
        const directory = scopeDirectory(scope);
        const index = await load(directory);
        if (index.revision !== input.expectedRevision) {
          conflict(input.expectedRevision, index.revision);
        }
        if (index.artifacts.length >= DESIGN_MAX_ARTIFACTS) {
          fail("LYRE_DESIGN_LIMIT_REACHED", "This workspace reached its design limit.");
        }
        const title = normalizeTitle(input.title);
        const bytes = documentBytes(input.html);
        const timestamp = now();
        const artifact: DesignArtifact = {
          id: designSlug(
            title,
            index.artifacts.map((candidate) => candidate.id),
          ),
          title,
          kind: input.kind,
          revision: 1,
          bytes,
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        await writeRevision(directory, artifact.id, 1, input.html, { source: "create" });
        const next = commit(index, [...index.artifacts, artifact]);
        await save(directory, next);
        return state(next, { artifact, html: input.html });
      });
    },

    async update(scope, context, input) {
      await assertSelected(scope, context);
      return enqueue(async () => {
        const directory = scopeDirectory(scope);
        const index = await load(directory);
        if (index.revision !== input.expectedRevision) {
          conflict(input.expectedRevision, index.revision);
        }
        const current = find(index, input.artifactId);
        const bytes = documentBytes(input.html);
        const artifact: DesignArtifact = {
          ...current,
          revision: current.revision + 1,
          bytes,
          updatedAt: now(),
        };
        await writeRevision(directory, artifact.id, artifact.revision, input.html, {
          source: "edit",
        });
        await pruneRevisions(directory, artifact);
        const next = commit(
          index,
          index.artifacts.map((candidate) => (candidate.id === artifact.id ? artifact : candidate)),
        );
        await save(directory, next);
        return state(next, { artifact, html: input.html });
      });
    },

    async rename(scope, context, input) {
      await assertSelected(scope, context);
      return enqueue(async () => {
        const directory = scopeDirectory(scope);
        const index = await load(directory);
        if (index.revision !== input.expectedRevision) {
          conflict(input.expectedRevision, index.revision);
        }
        const current = find(index, input.artifactId);
        const artifact: DesignArtifact = {
          ...current,
          title: normalizeTitle(input.title),
          updatedAt: now(),
        };
        const next = commit(
          index,
          index.artifacts.map((candidate) => (candidate.id === artifact.id ? artifact : candidate)),
        );
        await save(directory, next);
        return state(next, {
          artifact,
          html: await readRevision(directory, artifact.id, artifact.revision),
        });
      });
    },

    async remove(scope, context, input) {
      await assertSelected(scope, context);
      return enqueue(async () => {
        const directory = scopeDirectory(scope);
        const index = await load(directory);
        if (index.revision !== input.expectedRevision) {
          conflict(input.expectedRevision, index.revision);
        }
        find(index, input.artifactId);
        const next = commit(
          index,
          index.artifacts.filter((candidate) => candidate.id !== input.artifactId),
        );
        await save(directory, next);
        return state(next, null);
      });
    },

    async importMarkup(scope, context, input) {
      await assertSelected(scope, context);
      return enqueue(async () => {
        const directory = scopeDirectory(scope);
        const index = await load(directory);
        if (index.revision !== input.expectedRevision) {
          conflict(input.expectedRevision, index.revision);
        }

        const parsed = parseArtifactMarkup(input.markup);
        let entries: MarkupEntry[] = parsed.artifacts.filter(
          (entry) => entry.content.trim().length > 0,
        );
        let text = parsed.text;
        if (entries.length === 0 && /<html[\s>]/iu.test(input.markup)) {
          entries = [
            { identifier: "", type: "text/html", title: "", content: input.markup.trim() },
          ];
          text = "";
        }
        if (entries.length === 0) {
          fail(
            "LYRE_DESIGN_MARKUP_EMPTY",
            "No complete <artifact> block or HTML document was found.",
          );
        }
        if (entries.length > 20) {
          fail("LYRE_DESIGN_MARKUP_LIMIT", "Import at most 20 artifacts at once.");
        }

        let artifacts = cloneArtifacts(index.artifacts);
        const imported: ImportedDesign[] = [];
        let focus: DesignArtifact | null = null;
        let focusHtml = "";
        const target = input.artifactId
          ? (artifacts.find((candidate) => candidate.id === input.artifactId) ?? null)
          : null;
        if (input.artifactId && !target) {
          fail("LYRE_DESIGN_ARTIFACT_NOT_FOUND", "That design no longer exists.");
        }

        for (const [position, entry] of entries.entries()) {
          const bytes = documentBytes(entry.content);
          if (target && entries.length === 1) {
            const updated: DesignArtifact = {
              ...target,
              revision: target.revision + 1,
              bytes,
              updatedAt: now(),
            };
            await writeRevision(directory, updated.id, updated.revision, entry.content, {
              source: "import",
            });
            await pruneRevisions(directory, updated);
            artifacts = artifacts.map((candidate) =>
              candidate.id === updated.id ? updated : candidate,
            );
            imported.push({ artifactId: updated.id, title: updated.title, action: "updated" });
            focus = updated;
            focusHtml = entry.content;
            continue;
          }
          if (artifacts.length >= DESIGN_MAX_ARTIFACTS) {
            fail("LYRE_DESIGN_LIMIT_REACHED", "This workspace reached its design limit.");
          }
          const title = normalizeTitle(
            entry.title || entry.identifier || `Imported design ${position + 1}`,
          );
          const artifact: DesignArtifact = {
            id: designSlug(
              title,
              artifacts.map((candidate) => candidate.id),
            ),
            title,
            kind: inferKind(title, entry.type),
            revision: 1,
            bytes,
            createdAt: now(),
            updatedAt: now(),
          };
          await writeRevision(directory, artifact.id, 1, entry.content, { source: "import" });
          artifacts = [...artifacts, artifact];
          imported.push({ artifactId: artifact.id, title: artifact.title, action: "created" });
          focus = artifact;
          focusHtml = entry.content;
        }

        const next = commit(index, artifacts);
        await save(directory, next);
        return {
          state: state(next, focus ? { artifact: focus, html: focusHtml } : null),
          imported,
          text: text.slice(0, 20_000),
        };
      });
    },

    async listRevisions(scope, context, artifactId) {
      await assertSelected(scope, context);
      return enqueue(async () => {
        const directory = scopeDirectory(scope);
        const index = await load(directory);
        const artifact = find(index, artifactId);
        return {
          artifactId: artifact.id,
          snapshotRevision: index.revision,
          currentRevision: artifact.revision,
          retained: DESIGN_RETAINED_REVISIONS,
          revisions: await describeRevisions(directory, artifact),
        };
      });
    },

    async readRevision(scope, context, artifactId, revision) {
      await assertSelected(scope, context);
      return enqueue(async () => {
        const directory = scopeDirectory(scope);
        const index = await load(directory);
        const artifact = find(index, artifactId);
        const info = (await describeRevisions(directory, artifact)).find(
          (candidate) => candidate.revision === revision,
        );
        if (!info) {
          fail("LYRE_DESIGN_REVISION_UNAVAILABLE", "That revision is no longer stored.");
        }
        return {
          artifactId: artifact.id,
          info,
          html: await readRevision(directory, artifact.id, revision),
        };
      });
    },

    async restoreRevision(scope, context, input) {
      await assertSelected(scope, context);
      return enqueue(async () => {
        const directory = scopeDirectory(scope);
        const index = await load(directory);
        if (index.revision !== input.expectedRevision) {
          conflict(input.expectedRevision, index.revision);
        }
        const current = find(index, input.artifactId);
        if (input.revision === current.revision) {
          fail("LYRE_DESIGN_REVISION_IS_CURRENT", "That revision is already the current one.");
        }
        if (!(await fileExists(revisionFile(directory, current.id, input.revision)))) {
          fail("LYRE_DESIGN_REVISION_UNAVAILABLE", "That revision is no longer stored.");
        }
        const html = await readRevision(directory, current.id, input.revision);
        const artifact: DesignArtifact = {
          ...current,
          revision: current.revision + 1,
          bytes: documentBytes(html),
          updatedAt: now(),
        };
        await writeRevision(directory, artifact.id, artifact.revision, html, {
          source: "restore",
          from: input.revision,
        });
        await pruneRevisions(directory, artifact);
        const next = commit(
          index,
          index.artifacts.map((candidate) => (candidate.id === artifact.id ? artifact : candidate)),
        );
        await save(directory, next);
        return state(next, { artifact, html });
      });
    },

    async duplicate(scope, context, input) {
      await assertSelected(scope, context);
      return enqueue(async () => {
        const directory = scopeDirectory(scope);
        const index = await load(directory);
        if (index.revision !== input.expectedRevision) {
          conflict(input.expectedRevision, index.revision);
        }
        const source = find(index, input.artifactId);
        if (index.artifacts.length >= DESIGN_MAX_ARTIFACTS) {
          fail("LYRE_DESIGN_LIMIT_REACHED", "This workspace reached its design limit.");
        }
        const html = await readRevision(directory, source.id, source.revision);
        const title = normalizeTitle(
          input.title ?? titleWithSuffix(source.title, input.variant ? "variant" : "copy"),
        );
        const timestamp = now();
        const copy: DesignArtifact = {
          id: designSlug(
            title,
            index.artifacts.map((candidate) => candidate.id),
          ),
          title,
          kind: source.kind,
          revision: 1,
          bytes: documentBytes(html),
          createdAt: timestamp,
          updatedAt: timestamp,
          ...(input.variant ? { variantOf: source.variantOf ?? source.id } : {}),
        };
        await writeRevision(directory, copy.id, 1, html, {
          source: "duplicate",
          from: source.revision,
        });
        let artifacts: DesignArtifact[];
        if (source.order !== undefined) {
          // The gallery is hand-ordered: the copy sits right after the original.
          const sequence = sortDesignArtifacts(index.artifacts);
          const position = sequence.findIndex((candidate) => candidate.id === source.id);
          sequence.splice(position + 1, 0, copy);
          artifacts = withDesignOrder(sequence);
        } else {
          artifacts = [...index.artifacts, copy];
        }
        const next = commit(index, artifacts);
        await save(directory, next);
        const stored = next.artifacts.find((candidate) => candidate.id === copy.id) ?? copy;
        return state(next, { artifact: stored, html });
      });
    },

    async reorder(scope, context, input) {
      await assertSelected(scope, context);
      return enqueue(async () => {
        const directory = scopeDirectory(scope);
        const index = await load(directory);
        if (index.revision !== input.expectedRevision) {
          conflict(input.expectedRevision, index.revision);
        }
        const requested = [...new Set(input.artifactIds)];
        if (requested.length !== input.artifactIds.length) {
          fail("LYRE_DESIGN_ORDER_INVALID", "List each design at most once.");
        }
        const current = sortDesignArtifacts(index.artifacts);
        const byId = new Map(current.map((artifact) => [artifact.id, artifact]));
        for (const id of requested) {
          if (!byId.has(id))
            fail("LYRE_DESIGN_ARTIFACT_NOT_FOUND", "That design no longer exists.");
        }
        const listed = new Set(requested);
        const sequence = [
          ...requested.map((id) => byId.get(id) as DesignArtifact),
          ...current.filter((artifact) => !listed.has(artifact.id)),
        ];
        const artifacts = withDesignOrder(sequence);
        const unchanged = artifacts.every(
          (artifact) => byId.get(artifact.id)?.order === artifact.order,
        );
        if (unchanged) return state(index, null);
        const next = commit(index, artifacts);
        await save(directory, next);
        return state(next, null);
      });
    },

    async undo(scope, context, input) {
      await assertSelected(scope, context);
      return enqueue(async () => {
        const directory = scopeDirectory(scope);
        const index = await load(directory);
        if (index.revision !== input.expectedRevision) {
          conflict(input.expectedRevision, index.revision);
        }
        const cursor = index.history.cursor - 1;
        if (cursor < 0) fail("LYRE_DESIGN_NOTHING_TO_UNDO", "There is no earlier design change.");
        return restore(directory, index, cursor, input.artifactId);
      });
    },

    async redo(scope, context, input) {
      await assertSelected(scope, context);
      return enqueue(async () => {
        const directory = scopeDirectory(scope);
        const index = await load(directory);
        if (index.revision !== input.expectedRevision) {
          conflict(input.expectedRevision, index.revision);
        }
        const cursor = index.history.cursor + 1;
        if (cursor >= index.history.states.length) {
          fail("LYRE_DESIGN_NOTHING_TO_REDO", "There is no later design change.");
        }
        return restore(directory, index, cursor, input.artifactId);
      });
    },
  };
}
