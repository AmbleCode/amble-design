import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import {
  DESIGN_ENTRY_PATH,
  DESIGN_FILE_MAX_BYTES,
  DESIGN_FILES_MAX,
  DESIGN_FILES_MAX_BYTES,
  designFilePathSchema,
  type DesignFile,
} from "../../shared/actions/files";
import type { DesignScope, DesignService } from "../design-service";

/** Extensions stored and returned as text; everything else travels as base64. */
const TEXT = /\.(md|markdown|txt|csv|tsv|json|html?|css|js|mjs|jsx|ts|tsx|svg|yaml|yml|xml)$/iu;

export function isTextPath(file: string): boolean {
  return TEXT.test(file);
}

export interface DesignFileStore {
  list(
    scope: DesignScope,
    context: PluginHandlerContext,
    artifactId: string,
  ): Promise<DesignFile[]>;
  read(
    scope: DesignScope,
    context: PluginHandlerContext,
    artifactId: string,
    file: string,
  ): Promise<DesignFile & { content: string }>;
  write(
    scope: DesignScope,
    context: PluginHandlerContext,
    artifactId: string,
    file: string,
    content: string,
    encoding?: "utf8" | "base64",
  ): Promise<DesignFile>;
  remove(
    scope: DesignScope,
    context: PluginHandlerContext,
    artifactId: string,
    file: string,
  ): Promise<boolean>;
  /** The absolute path of an existing file, for readers that need one. */
  locate(
    scope: DesignScope,
    context: PluginHandlerContext,
    artifactId: string,
    file: string,
  ): Promise<string>;
}

function fail(code: string, detail: string): never {
  throw new Error(`${code}: ${detail}`);
}

export function createDesignFileStore(options: {
  dataDirectory: string;
  service: DesignService;
}): DesignFileStore {
  const { dataDirectory, service } = options;
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
    const run = queue.then(operation, operation);
    queue = run.catch(() => undefined);
    return run;
  };

  /** Reading the artifact first is the scope check: active workspace, this project, known design. */
  async function directory(scope: DesignScope, context: PluginHandlerContext, artifactId: string) {
    const { artifact } = await service.read(scope, context, artifactId);
    return path.join(
      dataDirectory,
      encodeURIComponent(scope.projectId),
      encodeURIComponent(scope.workspaceId),
      "artifacts",
      artifact.id,
      "files",
    );
  }

  /** Resolves a validated relative path, refusing links anywhere below the files directory. */
  async function resolve(root: string, file: string): Promise<string> {
    const parsed = designFilePathSchema.safeParse(file);
    if (!parsed.success) fail("LYRE_DESIGN_FILE_PATH_INVALID", "Use a plain relative file path.");
    if (file.toLowerCase() === DESIGN_ENTRY_PATH) {
      fail("LYRE_DESIGN_FILE_PATH_INVALID", "index.html is saved with update_design_artifact.");
    }
    let current = root;
    for (const part of ["", ...file.split("/")]) {
      current = path.join(current, part);
      const info = await lstat(current).catch(() => null);
      if (info?.isSymbolicLink()) fail("LYRE_DESIGN_FILE_PATH_INVALID", "Links are not supported.");
    }
    return current;
  }

  async function walk(root: string, prefix = ""): Promise<DesignFile[]> {
    const entries = await readdir(path.join(root, prefix), { withFileTypes: true }).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return [];
        throw error;
      },
    );
    const files: DesignFile[] = [];
    for (const entry of entries) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) files.push(...(await walk(root, relative)));
      else if (entry.isFile() && designFilePathSchema.safeParse(relative).success) {
        const info = await lstat(path.join(root, relative));
        files.push({
          path: relative,
          bytes: info.size,
          updatedAt: Math.max(0, Math.round(info.mtimeMs)),
          encoding: isTextPath(relative) ? "utf8" : "base64",
        });
      }
    }
    return files.sort((left, right) => left.path.localeCompare(right.path));
  }

  return {
    async list(scope, context, artifactId) {
      return walk(await directory(scope, context, artifactId));
    },
    async read(scope, context, artifactId, file) {
      const root = await directory(scope, context, artifactId);
      const target = await resolve(root, file);
      const info = await lstat(target).catch(() => null);
      if (!info?.isFile()) fail("LYRE_DESIGN_FILE_NOT_FOUND", "That file is not in this design.");
      if (info.size > DESIGN_FILE_MAX_BYTES) {
        fail("LYRE_DESIGN_FILE_TOO_LARGE", "Design files are limited to 10 MB.");
      }
      const encoding = isTextPath(file) ? "utf8" : "base64";
      return {
        path: file,
        bytes: info.size,
        updatedAt: Math.max(0, Math.round(info.mtimeMs)),
        encoding,
        content: (await readFile(target)).toString(encoding),
      };
    },
    async write(scope, context, artifactId, file, content, encoding) {
      const root = await directory(scope, context, artifactId);
      return enqueue(async () => {
        const target = await resolve(root, file);
        const bytes = Buffer.from(content, encoding ?? "utf8");
        if (bytes.byteLength > DESIGN_FILE_MAX_BYTES) {
          fail("LYRE_DESIGN_FILE_TOO_LARGE", "Design files are limited to 10 MB.");
        }
        const others = (await walk(root)).filter(
          (entry) => entry.path.toLowerCase() !== file.toLowerCase(),
        );
        const total = others.reduce((sum, entry) => sum + entry.bytes, bytes.byteLength);
        if (others.length >= DESIGN_FILES_MAX || total > DESIGN_FILES_MAX_BYTES) {
          fail("LYRE_DESIGN_FILE_LIMIT", "This design reached its file limit.");
        }
        await mkdir(path.dirname(target), { recursive: true });
        const temporary = `${target}.${randomUUID()}.tmp`;
        await writeFile(temporary, bytes);
        await rename(temporary, target);
        return {
          path: file,
          bytes: bytes.byteLength,
          updatedAt: Date.now(),
          encoding: isTextPath(file) ? "utf8" : "base64",
        };
      });
    },
    async locate(scope, context, artifactId, file) {
      const target = await resolve(await directory(scope, context, artifactId), file);
      const info = await lstat(target).catch(() => null);
      if (!info?.isFile()) fail("LYRE_DESIGN_FILE_NOT_FOUND", "That file is not in this design.");
      return target;
    },
    async remove(scope, context, artifactId, file) {
      const root = await directory(scope, context, artifactId);
      return enqueue(async () => {
        const target = await resolve(root, file);
        const info = await lstat(target).catch(() => null);
        if (!info?.isFile()) return false;
        await rm(target, { force: true });
        return true;
      });
    },
  };
}
