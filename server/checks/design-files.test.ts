import type { PluginHandlerContext } from "@amble/plugin/server";
import { describe, expect, test, vi } from "vitest";
import type { DesignFileStore } from "../files/store";
import { loadDesignFiles } from "./design-files";

const scope = { projectId: "p", workspaceId: "w" };
const host = {} as PluginHandlerContext;

function fakeStore(files: Record<string, { content: string; encoding: "utf8" | "base64" }>) {
  return {
    list: vi.fn(async () => Object.keys(files).map((path) => ({ path }))),
    read: vi.fn(async (_s: unknown, _c: unknown, _a: string, file: string) => ({
      path: file,
      ...files[file]!,
    })),
  } as unknown as DesignFileStore & { list: ReturnType<typeof vi.fn>; read: ReturnType<typeof vi.fn> };
}

describe("loadDesignFiles", () => {
  test("returns every file's bytes by relative path, decoding by the stored encoding", async () => {
    const store = fakeStore({
      "a.md": { content: "héllo", encoding: "utf8" },
      "img/b.png": { content: Buffer.from([9, 8, 7]).toString("base64"), encoding: "base64" },
    });
    const files = await loadDesignFiles(store, scope, host, "landing");
    expect([...files.keys()]).toEqual(["a.md", "img/b.png"]);
    expect(Buffer.from(files.get("a.md")!).toString("utf8")).toBe("héllo");
    expect([...files.get("img/b.png")!]).toEqual([9, 8, 7]);
    expect(store.list).toHaveBeenCalledWith(scope, host, "landing");
    expect(store.read).toHaveBeenCalledWith(scope, host, "landing", "img/b.png");
  });

  test("a design with no files gives an empty map without reading", async () => {
    const store = fakeStore({});
    expect((await loadDesignFiles(store, scope, host, "landing")).size).toBe(0);
    expect(store.read).not.toHaveBeenCalled();
  });

  test("a failure while listing or reading is passed on", async () => {
    const store = fakeStore({ "a.md": { content: "x", encoding: "utf8" } });
    store.read.mockRejectedValueOnce(new Error("LYRE_DESIGN_FILE_NOT_FOUND: gone"));
    await expect(loadDesignFiles(store, scope, host, "landing")).rejects.toThrow("FILE_NOT_FOUND");
  });
});
