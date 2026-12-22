import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCommentStore } from "./comments-store";
import { createDesignService } from "./design-service";
import { loadDesignSystemCore } from "./design-systems/core";
import { createDesignSystemService } from "./design-systems/service";
import { createDesignFileStore } from "./files/store";
import { createDesignPresetStore } from "./presets";
import { readReplaced, replaceFile } from "./replace-file";
import { createStudioStateStore } from "./state/store";
import { createWorkspaceDesignSystemStore } from "./system/workspace-design-system";

/**
 * Windows refuses to replace a file that something has open. This stands in for that on every
 * system: a rename fails while a read of its target is running, or for the next `left` renames.
 */
const windows = vi.hoisted(() => ({
  open: new Map<string, number>(),
  left: 0,
  code: "EPERM",
}));
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  return {
    ...real,
    readFile: async (file: string, options?: "utf8") => {
      windows.open.set(file, (windows.open.get(file) ?? 0) + 1);
      try {
        await new Promise((resolve) => setTimeout(resolve, 3));
        return await real.readFile(file, options);
      } finally {
        windows.open.set(file, windows.open.get(file)! - 1);
      }
    },
    rename: async (from: string, to: string) => {
      const refused = windows.left > 0 || (windows.open.get(to) ?? 0) > 0;
      if (windows.left > 0) windows.left -= 1;
      if (refused) {
        throw Object.assign(new Error(`${windows.code}: rename`), { code: windows.code });
      }
      await real.rename(from, to);
    },
  };
});

const scope = { projectId: "p", workspaceId: "w" };
const context = {
  amble: {
    workspaces: {
      ref: (id: string) => ({ refresh: async () => ({ id, projectId: "p", archivingAt: null }) }),
    },
  },
} as unknown as PluginHandlerContext;

let directory: string;
beforeEach(async () => {
  windows.left = 0;
  windows.code = "EPERM";
  windows.open.clear();
  directory = await mkdtemp(path.join(os.tmpdir(), "amble-design-replace-"));
});
afterEach(() => rm(directory, { recursive: true, force: true }));

/** Runs `work` while reads of the same thing overlap without a gap. */
async function whileReading(read: () => Promise<unknown>, work: () => Promise<unknown>) {
  let stop = false;
  const readers = [0, 1, 2].map(async (delay) => {
    await new Promise((resolve) => setTimeout(resolve, delay));
    while (!stop) await read();
  });
  try {
    await work();
  } finally {
    stop = true;
    await Promise.all(readers);
  }
}

describe("replacing a file", () => {
  const target = () => path.join(directory, "kept", "value.txt");

  it.each(["EPERM", "EACCES", "EBUSY"])("tries a rename refused with %s again", async (code) => {
    windows.code = code;
    windows.left = 3;
    await replaceFile(target(), "new");
    expect(await readReplaced(target(), "utf8")).toBe("new");
    expect(await readdir(path.dirname(target()))).toEqual(["value.txt"]);
  });

  it("gives up after about a second, keeping the old file and no temporary one", async () => {
    await replaceFile(target(), "old");
    windows.left = Number.MAX_SAFE_INTEGER;
    await expect(replaceFile(target(), "new")).rejects.toThrow("EPERM");
    expect(await readReplaced(target(), "utf8")).toBe("old");
    expect(await readdir(path.dirname(target()))).toEqual(["value.txt"]);
  });

  it("does not retry another kind of failure", async () => {
    windows.code = "ENOSPC";
    windows.left = 1;
    await expect(replaceFile(target(), "new")).rejects.toThrow("ENOSPC");
    expect(await readdir(path.dirname(target()))).toEqual([]);
  });

  it("is not held up by constant reading, and the last of two writes wins", async () => {
    await replaceFile(target(), "old");
    await whileReading(
      () => readReplaced(target()),
      () => Promise.all([replaceFile(target(), "first"), replaceFile(target(), "second")]),
    );
    expect(await readReplaced(target(), "utf8")).toBe("second");
  });
});

// Each store saves while Windows refuses its first renames, and while it is being read.
describe("every store's saves on Windows", () => {
  const service = () => createDesignService({ dataDirectory: directory });

  async function design() {
    const designs = service();
    const state = await designs.create(scope, context, {
      title: "Page",
      kind: "page",
      html: "<!doctype html><p>one</p>",
      expectedRevision: 1,
    });
    return { designs, id: state.document!.artifact.id };
  }

  it("designs", async () => {
    windows.left = 3;
    const { designs, id } = await design();
    windows.left = 3;
    await whileReading(
      () => designs.read(scope, context, id),
      () =>
        designs.update(scope, context, {
          artifactId: id,
          html: "<!doctype html><p>two</p>",
          expectedRevision: 2,
        }),
    );
    expect((await designs.read(scope, context, id)).html).toContain("two");
  });

  it("comments", async () => {
    const { designs, id } = await design();
    const comments = createCommentStore({ dataDirectory: directory, service: designs });
    const list = () => comments.list(scope, context, { artifactId: id });
    windows.left = 3;
    await whileReading(list, () =>
      comments.add(scope, context, {
        artifactId: id,
        text: "Bigger",
        target: {
          selector: "p",
          tag: "p",
          snippet: "one",
          point: { x: 0.5, y: 0.5 },
          rect: { left: 0, top: 0, width: 10, height: 10 },
        },
        expectedRevision: 1,
      }),
    );
    expect((await list()).comments).toHaveLength(1);
  });

  it("design files", async () => {
    const { designs, id } = await design();
    const files = createDesignFileStore({ dataDirectory: directory, service: designs });
    await files.write(scope, context, id, "notes.md", "old");
    const read = () => files.read(scope, context, id, "notes.md");
    windows.left = 3;
    await whileReading(read, () => files.write(scope, context, id, "notes.md", "new"));
    expect((await read()).content).toBe("new");
  });

  it("memory, project design system, questions and diagnostics", async () => {
    const { designs, id } = await design();
    const state = createStudioStateStore({ dataDirectory: directory, service: designs });
    await state.remember(scope, context, "workspace", "old");
    windows.left = 3;
    await whileReading(
      () => state.memory(scope, context),
      () => state.remember(scope, context, "workspace", "new"),
    );
    expect((await state.memory(scope, context)).workspace).toBe("new");

    windows.left = 3;
    await state.link(scope, context, {
      folder: ".",
      summary: "s",
      sourceFiles: [],
      colors: [],
      fonts: [],
      spacing: [],
      radius: [],
      shadows: [],
      extractedAt: "2026-01-01T00:00:00.000Z",
    });
    windows.left = 3;
    const asked = await state.ask(scope, context, {
      artifactId: id,
      questions: [{ id: "tone", type: "freeform", prompt: "Which tone?" }],
    });
    windows.left = 3;
    await state.answer(scope, context, {
      requestId: asked.requestId,
      status: "cancelled",
      answers: [],
    });
    windows.left = 3;
    await state.record(scope, context, {
      level: "error",
      code: "X",
      source: "test",
      message: "m",
    });
    expect(await state.diagnostics(scope, context)).toHaveLength(1);
  });

  it("workspace DESIGN.md", async () => {
    const store = createWorkspaceDesignSystemStore({ dataDirectory: directory });
    const sections = ["Theme", "Colors", "Typography", "Layout", "Components", "Motion", "Rules"];
    const content = `# S\n\n${sections.map((name) => `## ${name}\n\nAccent #c96442 on #f5f4ed.\n`).join("\n")}`;
    windows.left = 3;
    await store.set(scope, context, { content, expectedRevision: 0 });
    windows.left = 3;
    await whileReading(
      () => store.get(scope, context),
      () => store.set(scope, context, { content, expectedRevision: 1 }),
    );
    expect((await store.get(scope, context)).revision).toBe(2);
  });

  // The library comes from the generated bundle; build it with tools/codesign-ui/build.mjs.
  const core = loadDesignSystemCore();
  it.skipIf(!core)("a design system's own file", async () => {
    const designs = service();
    const systems = createDesignSystemService({
      dataDirectory: directory,
      core: core!,
      service: designs,
      files: createDesignFileStore({ dataDirectory: directory, service: designs }),
      presets: createDesignPresetStore(),
    });
    const list = await systems.list(scope, context);
    const copy = await systems.fork(scope, context, list.systems[0]!.id, "Mine");
    const id = copy.system.id;
    windows.left = 3;
    await systems.write(scope, context, { id, file: "DESIGN.md", content: "# Changed\n" });
    expect((await systems.read(scope, context, id)).designMd).toContain("Changed");
  });
});
