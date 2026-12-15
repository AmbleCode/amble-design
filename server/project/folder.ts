import { lstat, mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import {
  DESIGN_ENTRY_PATH,
  DESIGN_FILE_MAX_BYTES,
  DESIGN_FILES_MAX,
  designFilePathSchema,
} from "../../shared/actions/files";
import { designSlug } from "../../shared/design";
import type { DesignScope, DesignService } from "../design-service";
import { isTextPath, type DesignFileStore } from "../files/store";

/** Names the design a folder was saved from, so another folder is never overwritten by mistake. */
const MARKER = ".amble-design.json";
const DEFAULT_PARENT = "designs";

function fail(code: string, detail: string): never {
  throw new Error(`${code}: ${detail}`);
}

/** The project folder of an active workspace in this project. */
export async function workspaceRoot(
  scope: DesignScope,
  context: PluginHandlerContext,
): Promise<string> {
  const workspace = await context.paseo.workspaces.ref(scope.workspaceId).refresh();
  if (
    !workspace ||
    workspace.id !== scope.workspaceId ||
    workspace.projectId !== scope.projectId ||
    workspace.archivingAt ||
    !workspace.workspaceDirectory
  ) {
    fail("LYRE_DESIGN_SCOPE_DENIED", "Select an active workspace in this project.");
  }
  return realpath(workspace.workspaceDirectory);
}

/** A plain relative path below the project folder, with no link anywhere on the way. */
export async function inside(root: string, relative: string): Promise<string> {
  if (!designFilePathSchema.safeParse(relative).success) {
    fail("LYRE_DESIGN_FILE_PATH_INVALID", "Use a plain relative path inside the project.");
  }
  let current = root;
  for (const part of relative.split("/")) {
    current = path.join(current, part);
    const info = await lstat(current).catch(() => null);
    if (info?.isSymbolicLink()) fail("LYRE_DESIGN_FILE_PATH_INVALID", "Links are not supported.");
  }
  return current;
}

async function markedArtifact(folder: string): Promise<string | null> {
  try {
    const marker = JSON.parse(await readFile(path.join(folder, MARKER), "utf8")) as {
      artifactId?: unknown;
    };
    return typeof marker.artifactId === "string" ? marker.artifactId : null;
  } catch {
    return null;
  }
}

export function createProjectFolder(options: { service: DesignService; files: DesignFileStore }) {
  const { service, files } = options;

  async function folderFor(root: string, artifactId: string, title: string, asked?: string) {
    if (asked) return asked;
    const parent = path.join(root, DEFAULT_PARENT);
    for (const entry of await readdir(parent, { withFileTypes: true }).catch(() => [])) {
      if (!entry.isDirectory()) continue;
      if ((await markedArtifact(path.join(parent, entry.name))) === artifactId) {
        return `${DEFAULT_PARENT}/${entry.name}`;
      }
    }
    return `${DEFAULT_PARENT}/${designSlug(title)}`;
  }

  return {
    async save(
      scope: DesignScope,
      context: PluginHandlerContext,
      input: { artifactId: string; folder?: string },
    ) {
      const { artifact, html } = await service.read(scope, context, input.artifactId);
      const root = await workspaceRoot(scope, context);
      const folder = await folderFor(root, artifact.id, artifact.title, input.folder);
      const target = await inside(root, folder);
      const present = await readdir(target).catch(() => []);
      if (present.length > 0 && (await markedArtifact(target)) !== artifact.id) {
        fail("LYRE_DESIGN_FOLDER_IN_USE", `${folder} already holds other files. Name another one.`);
      }
      await mkdir(target, { recursive: true });
      await writeFile(path.join(target, MARKER), `${JSON.stringify({ artifactId: artifact.id })}\n`);
      const written = [DESIGN_ENTRY_PATH];
      await writeFile(await inside(root, `${folder}/${DESIGN_ENTRY_PATH}`), html, "utf8");
      for (const entry of await files.list(scope, context, artifact.id)) {
        const file = await files.read(scope, context, artifact.id, entry.path);
        const destination = await inside(root, `${folder}/${entry.path}`);
        await mkdir(path.dirname(destination), { recursive: true });
        await writeFile(destination, Buffer.from(file.content, file.encoding));
        written.push(entry.path);
      }
      return { folder, files: written, skipped: [] };
    },

    async load(
      scope: DesignScope,
      context: PluginHandlerContext,
      input: { artifactId: string; folder?: string; expectedRevision: number },
    ) {
      const current = await service.read(scope, context, input.artifactId);
      const root = await workspaceRoot(scope, context);
      const folder = await folderFor(
        root,
        current.artifact.id,
        current.artifact.title,
        input.folder,
      );
      const source = await inside(root, folder);
      const html = await readFile(await inside(root, `${folder}/${DESIGN_ENTRY_PATH}`), "utf8")
        .catch(() => fail("LYRE_DESIGN_FILE_MISSING", `${folder}/index.html was not found.`));
      if (html !== current.html) {
        await service.update(scope, context, {
          artifactId: current.artifact.id,
          html,
          expectedRevision: input.expectedRevision,
        });
      }
      const loaded = [DESIGN_ENTRY_PATH];
      const skipped: string[] = [];
      const pending = [""];
      while (pending.length > 0) {
        const prefix = pending.pop()!;
        for (const entry of await readdir(path.join(source, prefix), { withFileTypes: true })) {
          const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
          if (relative === DESIGN_ENTRY_PATH || entry.name.startsWith(".")) continue;
          const usable = designFilePathSchema.safeParse(relative).success;
          if (usable && entry.isDirectory()) {
            pending.push(relative);
            continue;
          }
          if (!usable || !entry.isFile() || loaded.length > DESIGN_FILES_MAX) {
            skipped.push(relative);
            continue;
          }
          const absolute = path.join(source, relative);
          if ((await lstat(absolute)).size > DESIGN_FILE_MAX_BYTES) {
            skipped.push(relative);
            continue;
          }
          const bytes = await readFile(absolute);
          const encoding = isTextPath(relative) ? "utf8" : "base64";
          await files.write(
            scope,
            context,
            current.artifact.id,
            relative,
            bytes.toString(encoding),
            encoding,
          );
          loaded.push(relative);
        }
      }
      return { folder, files: loaded, skipped };
    },
  };
}
