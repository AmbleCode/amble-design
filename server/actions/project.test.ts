import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  linkProjectDesignSystem,
  loadDesignFromProject,
  projectOperationNames,
  saveDesignToProject,
  unlinkProjectDesignSystem,
} from "../../shared/actions/project";
import { createDesignService, type DesignService } from "../design-service";
import { loadDesignSystemCore } from "../design-systems/core";
import type { DesignActionContext } from "./context";
import { registerProjectActions } from "./project";

const scope = { projectId: "p", workspaceId: "w" };
const html = "<!doctype html><html><body><h1>First</h1></body></html>";

let data: string;
let project: string;
let host: PluginHandlerContext;
let service: DesignService;
let handlers: Map<string, (input: unknown, context: unknown) => unknown>;

function register(extra: Partial<DesignActionContext> = {}) {
  handlers = new Map();
  registerProjectActions(
    { handle: ((c: { name: string }, h: never) => handlers.set(c.name, h)) as never },
    { service, presets: {} as never, dataDirectory: data, ...extra },
  );
}
const call = async (
  contract: { name: string; input: { parse(value: unknown): unknown } },
  input: object,
) => (await handlers.get(contract.name)!(contract.input.parse(input), host)) as any;

beforeEach(async () => {
  data = await mkdtemp(path.join(tmpdir(), "amble-design-project-actions-"));
  project = await mkdtemp(path.join(tmpdir(), "amble-design-project-dir-"));
  host = {
    paseo: {
      workspaces: {
        ref: () => ({
          refresh: async () => ({
            id: "w",
            projectId: "p",
            archivingAt: null,
            workspaceDirectory: project,
          }),
        }),
      },
    },
  } as unknown as PluginHandlerContext;
  service = createDesignService({ dataDirectory: data });
  await service.create(scope, host, {
    title: "Launch page",
    kind: "page",
    html,
    expectedRevision: 1,
  });
  register();
});
afterEach(async () => {
  await rm(data, { recursive: true, force: true });
  await rm(project, { recursive: true, force: true });
});

const target = { ...scope, artifactId: "launch-page" };

describe("project actions", () => {
  test("register the four operations", () => {
    expect([...handlers.keys()].sort()).toEqual([...projectOperationNames].sort());
  });

  test("every handler reports missing storage without a data directory", async () => {
    register({ dataDirectory: undefined });
    for (const [contract, input] of [
      [saveDesignToProject, target],
      [loadDesignFromProject, { ...target, expectedRevision: 1 }],
      [unlinkProjectDesignSystem, scope],
    ] as const) {
      await expect(
        Promise.resolve().then(() => handlers.get(contract.name)!(contract.input.parse(input), host)),
        contract.name,
      ).rejects.toThrow("LYRE_DESIGN_STORAGE_UNAVAILABLE");
    }
  });

  test("input validation: folders are plain relative paths and load needs a revision", () => {
    expect(saveDesignToProject.input.safeParse({ ...target, folder: "designs/a" }).success).toBe(true);
    for (const folder of ["../a", "/a", ".hidden", "a//b"]) {
      expect(saveDesignToProject.input.safeParse({ ...target, folder }).success, folder).toBe(false);
    }
    expect(loadDesignFromProject.input.safeParse(target).success).toBe(false);
    expect(loadDesignFromProject.input.safeParse({ ...target, expectedRevision: 0 }).success).toBe(false);
    expect(linkProjectDesignSystem.input.safeParse({ ...scope, folder: "../x" }).success).toBe(false);
  });

  test("save writes the design to the project and load reads edits back", async () => {
    const saved = await call(saveDesignToProject, target);
    expect(saved).toEqual({ folder: "designs/launch-page", files: ["index.html"], skipped: [] });
    const file = path.join(project, "designs", "launch-page", "index.html");
    expect(await readFile(file, "utf8")).toBe(html);
    await writeFile(file, html.replace("First", "Second"));
    const loaded = await call(loadDesignFromProject, { ...target, expectedRevision: 2 });
    expect(loaded.files).toEqual(["index.html"]);
    expect((await service.read(scope, host, "launch-page")).html).toContain("Second");
  });

  test("save refuses a folder outside the project and an occupied folder", async () => {
    await expect(call(saveDesignToProject, { ...target, folder: "x/../../y" })).rejects.toThrow();
    await mkdir(path.join(project, "taken"));
    await writeFile(path.join(project, "taken", "other.txt"), "x");
    await expect(call(saveDesignToProject, { ...target, folder: "taken" })).rejects.toThrow(
      "LYRE_DESIGN_FOLDER_IN_USE",
    );
  });

  test("unlinking when nothing is linked reports false", async () => {
    expect(await call(unlinkProjectDesignSystem, scope)).toEqual({ unlinked: false });
  });

  test.skipIf(loadDesignSystemCore() !== null)(
    "linking a design system reports it unavailable in a build without the library",
    async () => {
      await expect(call(linkProjectDesignSystem, scope)).rejects.toThrow(
        "LYRE_DESIGN_SYSTEMS_UNAVAILABLE",
      );
    },
  );

  test.skipIf(loadDesignSystemCore() === null)(
    "linking reads the project's styles and unlinking forgets them",
    async () => {
      await writeFile(path.join(project, "style.css"), ":root{--brand:#123456}");
      const linked = await call(linkProjectDesignSystem, scope);
      expect(linked.folder).toBe(".");
      expect(await call(unlinkProjectDesignSystem, scope)).toEqual({ unlinked: true });
    },
  );
});
