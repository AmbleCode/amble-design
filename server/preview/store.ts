import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { designPreviewSchema, type DesignPreview } from "../../shared/actions/preview";
import type { DesignScope, DesignService } from "../design-service";

const NONE: DesignPreview = { mode: null, url: null };

/** Only web addresses reach the preview frame; credentials in an address are refused. */
export function normalizePreview(input: DesignPreview): DesignPreview {
  if (input.mode !== "connected-url" && input.mode !== "external-app") {
    return { mode: input.mode, url: null };
  }
  if (!input.url) {
    if (input.mode === "external-app") return { mode: input.mode, url: null };
    throw new Error("LYRE_DESIGN_PREVIEW_URL_INVALID: Enter the development server's address.");
  }
  let url: URL;
  try {
    url = new URL(input.url);
  } catch {
    throw new Error("LYRE_DESIGN_PREVIEW_URL_INVALID: That is not a web address.");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("LYRE_DESIGN_PREVIEW_URL_INVALID: Use an http or https address.");
  }
  return { mode: input.mode, url: url.toString() };
}

const BUSY = new Set(["EPERM", "EACCES", "EBUSY"]);

/**
 * Windows refuses to replace a file that something has open for a moment. The store's own reads and
 * saves take turns, and a rename refused because of anything else (a virus scanner, a backup) is
 * tried again for about a second.
 */
async function replace(temporary: string, target: string) {
  for (let wait = 10; ; wait *= 2) {
    try {
      await rename(temporary, target);
      return;
    } catch (error) {
      if (!BUSY.has((error as NodeJS.ErrnoException).code ?? "") || wait > 1000) {
        await rm(temporary, { force: true }).catch(() => {});
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

export function createDesignPreviewStore(options: {
  dataDirectory: string;
  service: DesignService;
}) {
  async function file(scope: DesignScope, context: PluginHandlerContext, artifactId: string) {
    // Reading the artifact is the scope check.
    const { artifact } = await options.service.read(scope, context, artifactId);
    return path.join(
      options.dataDirectory,
      encodeURIComponent(scope.projectId),
      encodeURIComponent(scope.workspaceId),
      "artifacts",
      artifact.id,
      "preview.json",
    );
  }
  let queue: Promise<unknown> = Promise.resolve();
  /** One read or save at a time, so neither has the file open while the other replaces it. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = queue.then(work, work);
    queue = result.catch(() => undefined);
    return result;
  }
  return {
    async get(scope: DesignScope, context: PluginHandlerContext, artifactId: string) {
      const target = await file(scope, context, artifactId);
      const raw = await inTurn(() => readFile(target, "utf8").catch(() => null));
      if (raw === null) return NONE;
      try {
        const parsed = designPreviewSchema.safeParse(JSON.parse(raw));
        return parsed.success ? parsed.data : NONE;
      } catch {
        return NONE;
      }
    },
    async set(
      scope: DesignScope,
      context: PluginHandlerContext,
      artifactId: string,
      input: DesignPreview,
    ) {
      const target = await file(scope, context, artifactId);
      const next = normalizePreview(input);
      await inTurn(async () => {
        await mkdir(path.dirname(target), { recursive: true });
        const temporary = `${target}.${randomUUID()}.tmp`;
        await writeFile(temporary, JSON.stringify(next), "utf8");
        await replace(temporary, target);
      });
      return next;
    },
  };
}
