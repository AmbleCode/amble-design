import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createDesignService, type DesignService } from "../design-service";
import { createDesignFileStore, type DesignFileStore } from "../files/store";
import { createProjectFolder, inside, workspaceRoot } from "./folder";

const scope = { projectId: "p", workspaceId: "w" };
const html = "<!doctype html><html><body><h1>First</h1></body></html>";

let data: string;
let project: string;
let service: DesignService;
let files: DesignFileStore;
let folder: ReturnType<typeof createProjectFolder>;
let id: string;
let revision: number;

function hostFor(workspace: Record<string, unknown> | null) {
  return {
    paseo: {
      workspaces: {
        ref: () => ({ refresh: async () => workspace }),
      },
    },
  } as unknown as PluginHandlerContext;
}
const active = () =>
  hostFor({ id: "w", projectId: "p", archivingAt: null, workspaceDirectory: project });
let context: PluginHandlerContext;

beforeEach(async () => {
  data = await mkdtemp(path.join(tmpdir(), "amble-design-data-"));
  project = await mkdtemp(path.join(tmpdir(), "amble-design-project-"));
  context = active();
  service = createDesignService({ dataDirectory: data });
  files = createDesignFileStore({ dataDirectory: data, service });
  folder = createProjectFolder({ service, files });
  const made = await service.create(scope, context, {
    title: "Launch page",
    kind: "page",
    html,
    expectedRevision: 1,
  });
  id = made.document!.artifact.id;
  revision = made.snapshot.revision;
});
afterEach(async () => {
  await rm(data, { recursive: true, force: true });
  await rm(project, { recursive: true, force: true });
});

describe("workspaceRoot", () => {
  test("returns the real project folder of an active workspace", async () => {
    expect(await workspaceRoot(scope, context)).toBe(await (await import("node:fs/promises")).realpath(project));
  });

  test("refuses archived workspaces, other projects, other ids, missing folders and unknown workspaces", async () => {
    const base = { id: "w", projectId: "p", archivingAt: null, workspaceDirectory: project };
    for (const workspace of [
      { ...base, archivingAt: 123 },
      { ...base, projectId: "other" },
      { ...base, id: "other" },
      { ...base, workspaceDirectory: undefined },
      { ...base, workspaceDirectory: "" },
      null,
    ]) {
      await expect(workspaceRoot(scope, hostFor(workspace))).rejects.toThrow(
        "LYRE_DESIGN_SCOPE_DENIED",
      );
    }
  });
});

describe("inside", () => {
  test("joins plain relative paths under the root", async () => {
    expect(await inside(project, "a/b.txt")).toBe(path.join(project, "a", "b.txt"));
  });

  test("refuses traversal, absolute, hidden and empty paths", async () => {
    for (const bad of ["", "../x", "/etc", "a/../../x", ".git/config", "C:/x", "a//b"]) {
      await expect(inside(project, bad), bad).rejects.toThrow("LYRE_DESIGN_FILE_PATH_INVALID");
    }
  });

  test("refuses a link anywhere on the way", async () => {
    await mkdir(path.join(project, "real"));
    await symlink(path.join(project, "real"), path.join(project, "link"), "junction");
    await expect(inside(project, "link/file.txt")).rejects.toThrow("Links are not supported");
  });
});

describe("project folder (more)", () => {
  test("saving again reuses the folder it was saved to even after the title changed", async () => {
    const first = await folder.save(scope, context, { artifactId: id });
    expect(first.folder).toBe("designs/launch-page");
    const renamed = await service.rename(scope, context, {
      artifactId: id,
      title: "Totally different",
      expectedRevision: revision,
    });
    expect(renamed.document?.artifact.title).toBe("Totally different");
    const second = await folder.save(scope, context, { artifactId: id });
    expect(second.folder).toBe("designs/launch-page");
  });

  test("an explicit folder is used, marked, and may be overwritten by the same design", async () => {
    const saved = await folder.save(scope, context, { artifactId: id, folder: "out/design" });
    expect(saved.folder).toBe("out/design");
    expect(JSON.parse(await readFile(path.join(project, "out", "design", ".amble-design.json"), "utf8"))).toEqual({
      artifactId: id,
    });
    await folder.save(scope, context, { artifactId: id, folder: "out/design" });
    expect(await readFile(path.join(project, "out", "design", "index.html"), "utf8")).toBe(html);
  });

  test("a folder marked for another design is refused", async () => {
    await mkdir(path.join(project, "out"), { recursive: true });
    await writeFile(path.join(project, "out", ".amble-design.json"), JSON.stringify({ artifactId: "someone-else" }));
    await expect(folder.save(scope, context, { artifactId: id, folder: "out" })).rejects.toThrow(
      "LYRE_DESIGN_FOLDER_IN_USE",
    );
  });

  test("saving binary files keeps their bytes", async () => {
    const bytes = Buffer.from([0, 255, 128, 7]);
    await files.write(scope, context, id, "logo.png", bytes.toString("base64"), "base64");
    await folder.save(scope, context, { artifactId: id });
    expect((await readFile(path.join(project, "designs", "launch-page", "logo.png"))).equals(bytes)).toBe(true);
  });

  test("saving an unknown design or an inactive workspace is refused", async () => {
    await expect(folder.save(scope, context, { artifactId: "ghost" })).rejects.toThrow(
      "LYRE_DESIGN_ARTIFACT_NOT_FOUND",
    );
    const archived = hostFor({ id: "w", projectId: "p", archivingAt: 1, workspaceDirectory: project });
    await expect(folder.save(scope, archived, { artifactId: id })).rejects.toThrow();
  });

  test("loading without the saved index.html reports it missing", async () => {
    await expect(
      folder.load(scope, context, { artifactId: id, expectedRevision: revision }),
    ).rejects.toThrow("LYRE_DESIGN_FILE_MISSING");
  });

  test("loading an unchanged index.html adds no revision, a changed one honours expectedRevision", async () => {
    await folder.save(scope, context, { artifactId: id });
    const target = path.join(project, "designs", "launch-page");
    const unchanged = await folder.load(scope, context, { artifactId: id, expectedRevision: 999 });
    expect(unchanged.files).toEqual(["index.html"]);
    expect((await service.snapshot(scope, context)).artifacts[0]!.revision).toBe(1);
    await writeFile(path.join(target, "index.html"), html.replace("First", "Second"));
    await expect(
      folder.load(scope, context, { artifactId: id, expectedRevision: 999 }),
    ).rejects.toThrow("REVISION_CONFLICT");
    expect((await service.read(scope, context, id)).html).toBe(html);
    await folder.load(scope, context, { artifactId: id, expectedRevision: revision });
    expect((await service.read(scope, context, id)).html).toContain("Second");
  });

  test("loading skips hidden files, unusable names and the marker, and loads nested files", async () => {
    await folder.save(scope, context, { artifactId: id });
    const target = path.join(project, "designs", "launch-page");
    await mkdir(path.join(target, "deep", "er"), { recursive: true });
    await writeFile(path.join(target, "deep", "er", "x.css"), "x{}");
    await writeFile(path.join(target, ".secret"), "s");
    await writeFile(path.join(target, "bad name."), "b");
    const loaded = await folder.load(scope, context, { artifactId: id, expectedRevision: revision });
    expect(loaded.files).toContain("deep/er/x.css");
    expect(loaded.files).not.toContain(".secret");
    expect(loaded.skipped).toContain("bad name.");
    expect(loaded.skipped).not.toContain(".amble-design.json");
    expect((await files.read(scope, context, id, "deep/er/x.css")).content).toBe("x{}");
    await expect(files.read(scope, context, id, ".secret")).rejects.toThrow();
  });

  test("loading never removes stored files that are absent from the folder", async () => {
    await files.write(scope, context, id, "keep.md", "keep");
    await folder.save(scope, context, { artifactId: id });
    await rm(path.join(project, "designs", "launch-page", "keep.md"));
    await folder.load(scope, context, { artifactId: id, expectedRevision: revision });
    expect((await files.read(scope, context, id, "keep.md")).content).toBe("keep");
  });
});
