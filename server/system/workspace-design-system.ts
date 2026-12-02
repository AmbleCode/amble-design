import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { z } from "zod";
import {
  DESIGN_MD_MAX_CHARS,
  validateDesignMd,
  type DesignMdValidation,
} from "../../shared/design-md";

export interface WorkspaceScope {
  projectId: string;
  workspaceId: string;
}

export interface WorkspaceDesignSystemSource {
  kind: "manual" | "preset";
  presetId?: string;
  locale?: string;
}

export interface WorkspaceDesignSystem {
  exists: boolean;
  content: string;
  revision: number;
  updatedAt: number | null;
  source: WorkspaceDesignSystemSource | null;
  validation: DesignMdValidation;
}

export interface WorkspaceDesignSystemStore {
  get(scope: WorkspaceScope, context: PluginHandlerContext): Promise<WorkspaceDesignSystem>;
  set(
    scope: WorkspaceScope,
    context: PluginHandlerContext,
    input: { content: string; expectedRevision: number; source?: WorkspaceDesignSystemSource },
  ): Promise<WorkspaceDesignSystem>;
  /** Check the given text, or the stored file when `content` is undefined. */
  validate(
    scope: WorkspaceScope,
    context: PluginHandlerContext,
    content: string | undefined,
  ): Promise<DesignMdValidation>;
}

const metaSchema = z
  .strictObject({
    version: z.literal(1),
    revision: z.number().int().min(0),
    exists: z.boolean(),
    updatedAt: z.number().int().min(0).nullable(),
    source: z
      .strictObject({
        kind: z.enum(["manual", "preset"]),
        presetId: z.string().max(64).optional(),
        locale: z.string().max(12).optional(),
      })
      .nullable(),
  })
  .strict();

/** Nothing stored is not an error; the panel shows an empty state. */
function nothingStored(): DesignMdValidation {
  const { summary } = validateDesignMd("");
  return { ok: true, findings: [], summary: { ...summary, errors: 0 } };
}

function fail(code: string, detail: string): never {
  throw new Error(`${code}: ${detail}`);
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

/**
 * Same rule as the design service: the workspace must exist, belong to the project and not be
 * archiving. Duplicated here because the service keeps its check private, and this store lives
 * beside the artifact data rather than inside it.
 */
async function assertSelected(scope: WorkspaceScope, context: PluginHandlerContext): Promise<void> {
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

async function writeAtomic(file: string, contents: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  await writeFile(temporary, contents, "utf8");
  await rename(temporary, file);
}

/**
 * Keeps one DESIGN.md per workspace under the plugin's data directory, next to that workspace's
 * artifacts: `<data>/<project>/<workspace>/system/DESIGN.md` plus `meta.json`. It is plugin data;
 * nothing is written into project files.
 */
export function createWorkspaceDesignSystemStore(options: {
  dataDirectory: string;
  now?: () => number;
  /** Replaced in tests that have no host. */
  assertScope?: (scope: WorkspaceScope, context: PluginHandlerContext) => Promise<void>;
}): WorkspaceDesignSystemStore {
  const now = options.now ?? (() => Date.now());
  const assertScope = options.assertScope ?? assertSelected;
  let queue: Promise<unknown> = Promise.resolve();

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const run = queue.then(operation, operation);
    queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  function directory(scope: WorkspaceScope): string {
    return path.join(
      options.dataDirectory,
      segment(scope.projectId),
      segment(scope.workspaceId),
      "system",
    );
  }

  async function load(scope: WorkspaceScope): Promise<WorkspaceDesignSystem> {
    const folder = directory(scope);
    const rawMeta = await readFile(path.join(folder, "meta.json"), "utf8").catch(
      (error: NodeJS.ErrnoException) => {
        if (error?.code === "ENOENT") return null;
        throw error;
      },
    );
    let meta: z.infer<typeof metaSchema> = {
      version: 1,
      revision: 0,
      exists: false,
      updatedAt: null,
      source: null,
    };
    if (rawMeta !== null) {
      let value: unknown;
      try {
        value = JSON.parse(rawMeta);
      } catch {
        fail("LYRE_DESIGN_STORE_INVALID", "The workspace DESIGN.md record cannot be read.");
      }
      const parsed = metaSchema.safeParse(value);
      if (!parsed.success)
        fail("LYRE_DESIGN_STORE_INVALID", "The workspace DESIGN.md record cannot be read.");
      meta = parsed.data;
    }
    let content = "";
    if (meta.exists) {
      content = await readFile(path.join(folder, "DESIGN.md"), "utf8").catch(() => {
        fail("LYRE_DESIGN_DOCUMENT_MISSING", "The stored DESIGN.md is unavailable.");
      });
    }
    return {
      exists: meta.exists,
      content,
      revision: meta.revision,
      updatedAt: meta.updatedAt,
      source: meta.source,
      validation: meta.exists ? validateDesignMd(content) : nothingStored(),
    };
  }

  return {
    async get(scope, context) {
      await assertScope(scope, context);
      return enqueue(() => load(scope));
    },

    async set(scope, context, input) {
      await assertScope(scope, context);
      return enqueue(async () => {
        const current = await load(scope);
        if (input.expectedRevision !== current.revision) {
          fail(
            "LYRE_DESIGN_REVISION_CONFLICT",
            `The workspace DESIGN.md is at revision ${current.revision}; read it again before changing it.`,
          );
        }
        if (input.content.length > DESIGN_MD_MAX_CHARS) {
          fail(
            "LYRE_DESIGN_MD_INVALID",
            `DESIGN.md is limited to ${DESIGN_MD_MAX_CHARS} characters.`,
          );
        }
        const folder = directory(scope);
        const clearing = input.content.trim() === "";
        if (!clearing) {
          const result = validateDesignMd(input.content);
          if (!result.ok) {
            const first = result.findings
              .filter((finding) => finding.severity === "error")
              .slice(0, 3)
              .map(
                (finding) =>
                  `${finding.code}${finding.line ? ` (line ${finding.line})` : ""}: ${finding.message}`,
              );
            fail(
              "LYRE_DESIGN_MD_INVALID",
              `DESIGN.md has ${result.summary.errors} error${result.summary.errors === 1 ? "" : "s"}. ${first.join(" ")}`,
            );
          }
        }
        const revision = current.revision + 1;
        const updatedAt = now();
        if (clearing) await rm(path.join(folder, "DESIGN.md"), { force: true });
        else
          await writeAtomic(path.join(folder, "DESIGN.md"), input.content.replace(/\r\n?/gu, "\n"));
        await writeAtomic(
          path.join(folder, "meta.json"),
          JSON.stringify({
            version: 1,
            revision,
            exists: !clearing,
            updatedAt,
            source: clearing ? null : (input.source ?? { kind: "manual" }),
          }),
        );
        return load(scope);
      });
    },

    async validate(scope, context, content) {
      if (content !== undefined) return validateDesignMd(content);
      const stored = await this.get(scope, context);
      return stored.validation;
    },
  };
}
