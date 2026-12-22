import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createDesignPresetStore, createFilePresetStore, presetDirectoryCandidates } from "./index";
import * as store from "./store";

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "amble-design-presets-index-"));
  await mkdir(path.join(directory, "skill"), { recursive: true });
  const item = {
    id: "tiny",
    kind: "skill",
    name: "Tiny",
    summary: "A tiny skill",
    license: "MIT",
    fileCount: 2,
    entry: "SKILL.md",
    creatable: false,
    bytes: 10,
  };
  await writeFile(path.join(directory, "index.json"), JSON.stringify({ items: [item] }));
  await writeFile(
    path.join(directory, "skill", "tiny.json"),
    JSON.stringify({
      files: [
        { path: "notes.md", mediaType: "text/markdown", content: "notes" },
        { path: "SKILL.md", mediaType: "text/markdown", content: "entry" },
      ],
    }),
  );
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("presets/index", () => {
  test("re-exports the file store's factory and directory search", () => {
    expect(createFilePresetStore).toBe(store.createFilePresetStore);
    expect(presetDirectoryCandidates).toBe(store.presetDirectoryCandidates);
  });

  test("createDesignPresetStore reads from the directory it is given", async () => {
    const presets = createDesignPresetStore({ directory });
    const page = await presets.list();
    expect(page.skills.map((preset) => preset.id)).toEqual(["tiny"]);
    expect(page.systems).toEqual([]);
    expect(page.nextCursor).toBeNull();
  });

  test("a skill returns its entry file by default and a named file on request", async () => {
    const presets = createDesignPresetStore({ directory });
    const entry = await presets.get("skill", "tiny");
    expect(entry.file?.content).toBe("entry");
    expect(entry.preset.files).toEqual(["notes.md", "SKILL.md"]);
    expect((await presets.get("skill", "tiny", "notes.md")).file?.content).toBe("notes");
  });

  test("unknown ids, ids that try to leave the folder and unknown files are refused", async () => {
    const presets = createDesignPresetStore({ directory });
    await expect(presets.get("skill", "nope")).rejects.toThrow("LYRE_DESIGN_PRESET_NOT_FOUND");
    await expect(presets.get("skill", "../index")).rejects.toThrow("LYRE_DESIGN_PRESET_NOT_FOUND");
    await expect(presets.get("template", "tiny")).rejects.toThrow("LYRE_DESIGN_PRESET_NOT_FOUND");
    await expect(presets.get("skill", "tiny", "missing.md")).rejects.toThrow(
      "LYRE_DESIGN_PRESET_FILE_NOT_FOUND",
    );
  });
});
