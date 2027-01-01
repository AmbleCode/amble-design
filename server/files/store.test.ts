import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  DESIGN_FILE_MAX_BYTES,
  DESIGN_FILES_MAX,
  designFilePathSchema,
} from "../../shared/actions/files";
import { createDesignService, type DesignService } from "../design-service";
import { createDesignFileStore, isTextPath, type DesignFileStore } from "./store";

const scope = { projectId: "p", workspaceId: "w" };
const host = {
  amble: {
    workspaces: {
      ref: (id: string) => ({ refresh: async () => ({ id, projectId: "p", archivingAt: null }) }),
    },
  },
} as unknown as PluginHandlerContext;

let dataDirectory: string;
let service: DesignService;
let store: DesignFileStore;

beforeEach(async () => {
  dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-design-files-"));
  service = createDesignService({ dataDirectory, now: () => 1_700_000_000_000 });
  store = createDesignFileStore({ dataDirectory, service });
  const snapshot = await service.snapshot(scope, host);
  await service.create(scope, host, {
    title: "Landing",
    kind: "page",
    html: "<!doctype html><html><body>Hi</body></html>",
    expectedRevision: snapshot.revision,
  });
});
afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
});

const write = (file: string, content: string, encoding?: "utf8" | "base64") =>
  store.write(scope, host, "landing", file, content, encoding);

describe("isTextPath", () => {
  test("recognises text extensions regardless of case and treats the rest as binary", () => {
    for (const name of ["a.md", "b.JSON", "c.tsx", "d.svg", "e.yml", "f.CSS", "dir/g.html"]) {
      expect(isTextPath(name)).toBe(true);
    }
    for (const name of ["a.png", "b.pdf", "c.docx", "noextension", "d.md.bin"]) {
      expect(isTextPath(name)).toBe(false);
    }
  });
});

describe("design file paths", () => {
  test("accept plain nested names and reject traversal, hidden, drive and trailing-dot names", () => {
    for (const ok of ["a.md", "assets/logo.svg", "My notes (1).txt", "a/b/c/d/e/f.txt", "ünï.md"]) {
      expect(designFilePathSchema.safeParse(ok).success).toBe(true);
    }
    for (const bad of [
      "",
      "../a.md",
      "a/../b.md",
      "/abs.md",
      "C:\\x.md",
      "C:/x.md",
      ".hidden",
      "a/.hidden",
      "a//b",
      "a\\b",
      "name.",
      "dir /x.md",
      "a/b/c/d/e/f/g.txt",
      "x".repeat(201),
    ]) {
      expect(designFilePathSchema.safeParse(bad).success, bad).toBe(false);
    }
  });
});

describe("design file store", () => {
  test("writes, lists (sorted), reads text and base64 files and reports bytes", async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const text = await write("notes/brief.md", "# Brief");
    expect(text).toMatchObject({ path: "notes/brief.md", bytes: 7, encoding: "utf8" });
    const image = await write("logo.png", png.toString("base64"), "base64");
    expect(image).toMatchObject({ bytes: png.length, encoding: "base64" });
    expect((await store.list(scope, host, "landing")).map((entry) => entry.path)).toEqual([
      "logo.png",
      "notes/brief.md",
    ]);
    expect(await store.read(scope, host, "landing", "notes/brief.md")).toMatchObject({
      content: "# Brief",
      encoding: "utf8",
    });
    const read = await store.read(scope, host, "landing", "logo.png");
    expect(Buffer.from(read.content, "base64").equals(png)).toBe(true);
  });

  test("a new design has no files and overwriting replaces content", async () => {
    expect(await store.list(scope, host, "landing")).toEqual([]);
    await write("a.txt", "one");
    await write("a.txt", "two");
    expect((await store.read(scope, host, "landing", "a.txt")).content).toBe("two");
    expect(await store.list(scope, host, "landing")).toHaveLength(1);
  });

  test("index.html is reserved for update_design_artifact in any case", async () => {
    for (const name of ["index.html", "INDEX.HTML"]) {
      await expect(write(name, "x")).rejects.toThrow("LYRE_DESIGN_FILE_PATH_INVALID");
      await expect(store.read(scope, host, "landing", name)).rejects.toThrow(
        "LYRE_DESIGN_FILE_PATH_INVALID",
      );
    }
  });

  test("invalid paths are refused for every operation", async () => {
    for (const bad of ["../x.txt", ".env", "a//b.txt", "C:/x.txt"]) {
      await expect(write(bad, "x")).rejects.toThrow("LYRE_DESIGN_FILE_PATH_INVALID");
      await expect(store.read(scope, host, "landing", bad)).rejects.toThrow(
        "LYRE_DESIGN_FILE_PATH_INVALID",
      );
      await expect(store.remove(scope, host, "landing", bad)).rejects.toThrow(
        "LYRE_DESIGN_FILE_PATH_INVALID",
      );
      await expect(store.locate(scope, host, "landing", bad)).rejects.toThrow(
        "LYRE_DESIGN_FILE_PATH_INVALID",
      );
    }
  });

  test("reading or locating a missing file reports not found", async () => {
    await expect(store.read(scope, host, "landing", "nope.md")).rejects.toThrow(
      "LYRE_DESIGN_FILE_NOT_FOUND",
    );
    await expect(store.locate(scope, host, "landing", "nope.md")).rejects.toThrow(
      "LYRE_DESIGN_FILE_NOT_FOUND",
    );
    await write("dir/x.md", "x");
    await expect(store.read(scope, host, "landing", "dir")).rejects.toThrow(
      "LYRE_DESIGN_FILE_NOT_FOUND",
    );
  });

  test("locate returns an absolute path inside the design's files folder", async () => {
    await write("a/b.md", "x");
    const located = await store.locate(scope, host, "landing", "a/b.md");
    expect(path.isAbsolute(located)).toBe(true);
    expect(path.relative(dataDirectory, located).split(path.sep)).toEqual([
      "p",
      "w",
      "artifacts",
      "landing",
      "files",
      "a",
      "b.md",
    ]);
  });

  test("remove reports whether a file existed", async () => {
    await write("a.md", "x");
    expect(await store.remove(scope, host, "landing", "a.md")).toBe(true);
    expect(await store.remove(scope, host, "landing", "a.md")).toBe(false);
    expect(await store.list(scope, host, "landing")).toEqual([]);
  });

  test("a file over the size limit is refused and nothing is written", async () => {
    await expect(write("big.txt", "x".repeat(DESIGN_FILE_MAX_BYTES + 1))).rejects.toThrow(
      "LYRE_DESIGN_FILE_TOO_LARGE",
    );
    expect(await store.list(scope, host, "landing")).toEqual([]);
    const exact = await write("exact.txt", "x".repeat(DESIGN_FILE_MAX_BYTES));
    expect(exact.bytes).toBe(DESIGN_FILE_MAX_BYTES);
  });

  test("the file count limit refuses a new file but still allows overwriting", async () => {
    for (let index = 0; index < DESIGN_FILES_MAX; index += 1) await write(`f${index}.txt`, "x");
    await expect(write("one-more.txt", "x")).rejects.toThrow("LYRE_DESIGN_FILE_LIMIT");
    // Case-insensitive overwrite of an existing name does not count as a new file.
    await expect(write("F0.TXT", "y")).resolves.toMatchObject({ bytes: 1 });
  }, 60_000);

  test("the total size limit is enforced across files", async () => {
    const chunk = "x".repeat(DESIGN_FILE_MAX_BYTES);
    for (let index = 0; index < 4; index += 1) await write(`big${index}.txt`, chunk);
    await expect(write("tip.txt", "x")).rejects.toThrow("LYRE_DESIGN_FILE_LIMIT");
  });

  test("an unknown design or a workspace outside the scope is refused", async () => {
    await expect(store.list(scope, host, "ghost")).rejects.toThrow(
      "LYRE_DESIGN_ARTIFACT_NOT_FOUND",
    );
    await expect(store.write(scope, host, "ghost", "a.md", "x")).rejects.toThrow(
      "LYRE_DESIGN_ARTIFACT_NOT_FOUND",
    );
    const other = {
      amble: {
        workspaces: {
          ref: (id: string) => ({
            refresh: async () => ({ id, projectId: "someone-else", archivingAt: null }),
          }),
        },
      },
    } as unknown as PluginHandlerContext;
    await expect(store.list(scope, other, "landing")).rejects.toThrow();
  });

  test("files of different designs and workspaces are kept apart", async () => {
    await write("a.md", "landing");
    const snapshot = await service.snapshot(scope, host);
    await service.create(scope, host, {
      title: "Other",
      kind: "page",
      html: "<!doctype html><html><body>o</body></html>",
      expectedRevision: snapshot.revision,
    });
    expect(await store.list(scope, host, "other")).toEqual([]);
    await expect(store.read(scope, host, "other", "a.md")).rejects.toThrow(
      "LYRE_DESIGN_FILE_NOT_FOUND",
    );
  });

  test("concurrent writes are all kept", async () => {
    await Promise.all(Array.from({ length: 12 }, (_, i) => write(`c${i}.txt`, `v${i}`)));
    expect(await store.list(scope, host, "landing")).toHaveLength(12);
  });

  test("links inside the files folder are refused", async (context) => {
    await write("real/a.md", "x");
    const root = path.join(dataDirectory, "p", "w", "artifacts", "landing", "files");
    try {
      await symlink(path.join(root, "real"), path.join(root, "link"), "junction");
    } catch {
      context.skip();
      return;
    }
    await expect(store.read(scope, host, "landing", "link/a.md")).rejects.toThrow(
      "LYRE_DESIGN_FILE_PATH_INVALID",
    );
    await expect(write("link/b.md", "x")).rejects.toThrow("LYRE_DESIGN_FILE_PATH_INVALID");
  });

  test("files that do not satisfy the path rules are left out of listings", async () => {
    await write("ok.md", "x");
    const root = path.join(dataDirectory, "p", "w", "artifacts", "landing", "files");
    await mkdir(root, { recursive: true });
    await writeFile(path.join(root, ".hidden"), "x");
    expect((await store.list(scope, host, "landing")).map((entry) => entry.path)).toEqual([
      "ok.md",
    ]);
  });
});
