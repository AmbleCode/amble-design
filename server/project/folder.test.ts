import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createDesignService, type DesignService } from "../design-service";
import { createDesignFileStore, type DesignFileStore } from "../files/store";
import { createProjectFolder } from "./folder";

const scope = { projectId: "p", workspaceId: "w" };
const html = "<!doctype html><html><body><h1>First</h1></body></html>";

let data: string;
let project: string;
let context: PluginHandlerContext;
let service: DesignService;
let files: DesignFileStore;
let folder: ReturnType<typeof createProjectFolder>;
let id: string;
let revision: number;

beforeEach(async () => {
  data = await mkdtemp(path.join(tmpdir(), "amble-design-data-"));
  project = await mkdtemp(path.join(tmpdir(), "amble-design-project-"));
  context = {
    paseo: {
      workspaces: {
        ref: (workspaceId: string) => ({
          refresh: async () => ({
            id: workspaceId,
            projectId: "p",
            archivingAt: null,
            workspaceDirectory: project,
          }),
        }),
      },
    },
  } as unknown as PluginHandlerContext;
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
  await files.write(scope, context, id, "data/prices.json", "[1]");
});

afterEach(async () => {
  await rm(data, { recursive: true, force: true });
  await rm(project, { recursive: true, force: true });
});

const at = (...parts: string[]) => path.join(project, "designs", "launch-page", ...parts);

describe("project folder", () => {
  test("saves a design as ordinary files and loads the edits back", async () => {
    const saved = await folder.save(scope, context, { artifactId: id });
    expect(saved).toEqual({
      folder: "designs/launch-page",
      files: ["index.html", "data/prices.json"],
      skipped: [],
    });
    expect(await readFile(at("index.html"), "utf8")).toBe(html);
    expect(await readFile(at("data", "prices.json"), "utf8")).toBe("[1]");

    await writeFile(at("index.html"), html.replace("First", "Second"));
    await writeFile(at("notes.md"), "# Notes");
    const loaded = await folder.load(scope, context, {
      artifactId: id,
      expectedRevision: revision,
    });
    expect(loaded.files).toEqual(["index.html", "notes.md", "data/prices.json"]);
    expect((await service.read(scope, context, id)).html).toContain("Second");
    expect((await files.read(scope, context, id, "notes.md")).content).toBe("# Notes");
  });

  test("refuses a folder that holds something else", async () => {
    await mkdir(at(), { recursive: true });
    await writeFile(at("index.html"), "mine");
    await expect(folder.save(scope, context, { artifactId: id })).rejects.toThrow(
      "LYRE_DESIGN_FOLDER_IN_USE",
    );
    expect(await readFile(at("index.html"), "utf8")).toBe("mine");
  });

  test("stays inside the project", async () => {
    await expect(
      folder.save(scope, context, { artifactId: id, folder: "../outside" }),
    ).rejects.toThrow("LYRE_DESIGN_FILE_PATH_INVALID");
    await symlink(data, path.join(project, "linked"), "junction");
    await expect(
      folder.save(scope, context, { artifactId: id, folder: "linked/out" }),
    ).rejects.toThrow("Links are not supported");
  });
});
