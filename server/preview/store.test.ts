import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DesignService } from "../design-service";
import { createDesignPreviewStore } from "./store";

/** Renames to refuse before the real one is allowed, as Windows does while the target is open. */
const refused = vi.hoisted(() => ({ left: 0, code: "EPERM" }));
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  return {
    ...real,
    rename: async (from: string, to: string) => {
      if (refused.left > 0) {
        refused.left -= 1;
        throw Object.assign(new Error(`${refused.code}: rename`), { code: refused.code });
      }
      await real.rename(from, to);
    },
  };
});

const scope = { projectId: "p", workspaceId: "w" };
const context = {} as never;
const service = {
  read: async () => ({ artifact: { id: "landing" } }),
} as unknown as DesignService;
const saved = { mode: "connected-url" as const, url: "http://127.0.0.1:5173/" };

describe("saving the preview setting", () => {
  let dataDirectory: string;
  const folder = () => path.join(dataDirectory, "p", "w", "artifacts", "landing");
  beforeEach(async () => {
    refused.left = 0;
    refused.code = "EPERM";
    dataDirectory = await mkdtemp(path.join(os.tmpdir(), "design-preview-"));
  });
  afterEach(() => rm(dataDirectory, { recursive: true, force: true }));

  it.each(["EPERM", "EACCES", "EBUSY"])("tries a rename refused with %s again", async (code) => {
    const store = createDesignPreviewStore({ dataDirectory, service });
    refused.code = code;
    refused.left = 3;
    await store.set(scope, context, "landing", saved);
    expect(await store.get(scope, context, "landing")).toEqual(saved);
    expect(await readdir(folder())).toEqual(["preview.json"]);
  });

  it("gives up after about a second and leaves no temporary file", async () => {
    const store = createDesignPreviewStore({ dataDirectory, service });
    refused.left = Number.MAX_SAFE_INTEGER;
    await expect(store.set(scope, context, "landing", saved)).rejects.toThrow("EPERM");
    expect(await readdir(folder())).toEqual([]);
  });

  it("does not retry another kind of failure", async () => {
    const store = createDesignPreviewStore({ dataDirectory, service });
    refused.code = "ENOSPC";
    refused.left = 1;
    await expect(store.set(scope, context, "landing", saved)).rejects.toThrow("ENOSPC");
  });

  it("saves twice at once while the setting is being read", async () => {
    const store = createDesignPreviewStore({ dataDirectory, service });
    await store.set(scope, context, "landing", saved);
    let stop = false;
    const reading = (async () => {
      while (!stop) await store.get(scope, context, "landing");
    })();
    try {
      for (let round = 0; round < 20; round += 1) {
        await Promise.all([
          store.set(scope, context, "landing", saved),
          store.set(scope, context, "landing", saved),
        ]);
      }
    } finally {
      stop = true;
      await reading;
    }
  });
});
