import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { getProjectPreset, listProjectPresets } from "./project";

const scope = { projectId: "p", workspaceId: "w" };
let project: string;
let context: PluginHandlerContext;

beforeEach(async () => {
  project = await mkdtemp(path.join(tmpdir(), "amble-design-presets-"));
  context = {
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
  const skills = path.join(project, "design-presets", "skill");
  await mkdir(path.join(skills, "house-style"), { recursive: true });
  await writeFile(
    path.join(skills, "house-style", "SKILL.md"),
    "---\nname: house-style\ndescription: How we lay out screens.\n---\n\n# House style\n",
  );
  await writeFile(path.join(skills, "form-layout.md"), "# Forms\n\nOur own form rules.\n");
});
afterEach(async () => {
  await rm(project, { recursive: true, force: true });
});

describe("project presets", () => {
  test("lists what the project keeps, as folders or single files", async () => {
    const listed = await listProjectPresets(scope, context, "skill");
    expect(listed.map((item) => [item.id, item.summary])).toEqual([
      ["form-layout", "Our own form rules."],
      ["house-style", "How we lay out screens."],
    ]);
    expect(await listProjectPresets(scope, context, "skill", "screens")).toHaveLength(1);
    expect(await listProjectPresets(scope, context, "scaffold")).toEqual([]);
  });

  test("reads one, and leaves unknown ids to the bundled catalogue", async () => {
    const own = await getProjectPreset(scope, context, "skill", "house-style");
    expect(own?.file.content).toContain("# House style");
    expect(await getProjectPreset(scope, context, "skill", "motion-video")).toBeNull();
    await expect(
      getProjectPreset(scope, context, "skill", "house-style", "../form-layout.md"),
    ).rejects.toThrow("LYRE_DESIGN_PRESET_FILE_NOT_FOUND");
  });

  test("is empty without a readable project", async () => {
    expect(await listProjectPresets(scope, {} as PluginHandlerContext, "skill")).toEqual([]);
  });
});
