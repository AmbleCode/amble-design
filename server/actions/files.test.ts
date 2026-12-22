import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  deleteDesignFile,
  DESIGN_FILE_MAX_BYTES,
  filesOperationNames,
  listDesignFiles,
  readDesignFile,
  writeDesignFile,
} from "../../shared/actions/files";
import { createDesignService, type DesignService } from "../design-service";
import type { DesignActionContext } from "./context";
import { registerFilesActions } from "./files";

const scope = { projectId: "p", workspaceId: "w" };
const host = {
  paseo: {
    workspaces: {
      ref: (id: string) => ({ refresh: async () => ({ id, projectId: "p", archivingAt: null }) }),
    },
  },
} as unknown as PluginHandlerContext;

let dataDirectory: string;
let service: DesignService;
let handlers: Map<string, (input: unknown, context: unknown) => unknown>;

function register(extra: Partial<DesignActionContext> = {}) {
  handlers = new Map();
  registerFilesActions(
    { handle: ((c: { name: string }, h: never) => handlers.set(c.name, h)) as never },
    { service, presets: {} as never, dataDirectory, ...extra },
  );
}
const call = async (
  contract: { name: string; input: { parse(value: unknown): unknown } },
  input: object,
) => (await handlers.get(contract.name)!(contract.input.parse(input), host)) as any;

const target = { ...scope, artifactId: "landing" };

beforeEach(async () => {
  dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-design-files-actions-"));
  service = createDesignService({ dataDirectory, now: () => 1_700_000_000_000 });
  const snapshot = await service.snapshot(scope, host);
  await service.create(scope, host, {
    title: "Landing",
    kind: "page",
    html: "<!doctype html><html><body>Hi</body></html>",
    expectedRevision: snapshot.revision,
  });
  register();
});
afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
});

describe("design file actions", () => {
  test("register the four agent operations", () => {
    expect([...handlers.keys()].sort()).toEqual([...filesOperationNames].sort());
  });

  test("write, list, read and delete round trip", async () => {
    expect(await call(listDesignFiles, target)).toEqual({ files: [] });
    const written = await call(writeDesignFile, { ...target, path: "DESIGN.md", content: "# Rules" });
    expect(written).toMatchObject({ path: "DESIGN.md", bytes: 7, encoding: "utf8" });
    expect((await call(listDesignFiles, target)).files.map((f: any) => f.path)).toEqual([
      "DESIGN.md",
    ]);
    expect((await call(readDesignFile, { ...target, path: "DESIGN.md" })).content).toBe("# Rules");
    expect(await call(deleteDesignFile, { ...target, path: "DESIGN.md" })).toEqual({
      removed: true,
    });
    expect(await call(deleteDesignFile, { ...target, path: "DESIGN.md" })).toEqual({
      removed: false,
    });
  });

  test("binary files travel as base64", async () => {
    const bytes = Buffer.from([1, 2, 3, 255]);
    await call(writeDesignFile, {
      ...target,
      path: "dot.png",
      content: bytes.toString("base64"),
      encoding: "base64",
    });
    const read = await call(readDesignFile, { ...target, path: "dot.png" });
    expect(read.encoding).toBe("base64");
    expect(Buffer.from(read.content, "base64").equals(bytes)).toBe(true);
  });

  test("contract rejects traversal, hidden files, bad encodings, extras and oversized content", () => {
    const write = (value: object) =>
      writeDesignFile.input.safeParse({ ...target, path: "a.md", content: "x", ...value }).success;
    expect(write({})).toBe(true);
    expect(write({ path: "../a.md" })).toBe(false);
    expect(write({ path: ".env" })).toBe(false);
    expect(write({ encoding: "hex" })).toBe(false);
    expect(write({ extra: 1 })).toBe(false);
    expect(write({ content: "x".repeat(Math.ceil((DESIGN_FILE_MAX_BYTES * 4) / 3) + 5) })).toBe(
      false,
    );
    expect(readDesignFile.input.safeParse({ ...target, path: "a/../b" }).success).toBe(false);
    expect(listDesignFiles.input.safeParse({ ...scope, artifactId: "../x" }).success).toBe(false);
  });

  test("index.html cannot be written or deleted and a missing file reports not found", async () => {
    await expect(
      call(writeDesignFile, { ...target, path: "index.html", content: "x" }),
    ).rejects.toThrow("LYRE_DESIGN_FILE_PATH_INVALID");
    await expect(call(deleteDesignFile, { ...target, path: "index.html" })).rejects.toThrow(
      "LYRE_DESIGN_FILE_PATH_INVALID",
    );
    await expect(call(readDesignFile, { ...target, path: "nope.md" })).rejects.toThrow(
      "LYRE_DESIGN_FILE_NOT_FOUND",
    );
  });

  test("an unknown design is refused for every operation", async () => {
    const ghost = { ...scope, artifactId: "ghost" };
    for (const [contract, input] of [
      [listDesignFiles, ghost],
      [readDesignFile, { ...ghost, path: "a.md" }],
      [writeDesignFile, { ...ghost, path: "a.md", content: "x" }],
      [deleteDesignFile, { ...ghost, path: "a.md" }],
    ] as const) {
      await expect(call(contract, input)).rejects.toThrow("LYRE_DESIGN_ARTIFACT_NOT_FOUND");
    }
  });

  test("without a data directory every operation reports storage unavailable", async () => {
    register({ dataDirectory: undefined });
    for (const [contract, input] of [
      [listDesignFiles, target],
      [readDesignFile, { ...target, path: "a.md" }],
      [writeDesignFile, { ...target, path: "a.md", content: "x" }],
      [deleteDesignFile, { ...target, path: "a.md" }],
    ] as const) {
      await expect(call(contract, input)).rejects.toThrow("LYRE_DESIGN_STORAGE_UNAVAILABLE");
    }
  });
});
