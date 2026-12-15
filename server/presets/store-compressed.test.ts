import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, test } from "vitest";
import { createFilePresetStore } from "./store";

let directory: string | undefined;
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

describe("a packaged preset", () => {
  test("is read from its gzipped file", async () => {
    directory = await mkdtemp(path.join(tmpdir(), "design-presets-"));
    const item = {
      id: "plain",
      kind: "system",
      name: "Plain",
      summary: "A plain system.",
      license: "MIT",
      category: "",
      fileCount: 1,
      entry: "DESIGN.md",
      creatable: false,
      bytes: 1,
    };
    await writeFile(path.join(directory, "index.json"), JSON.stringify({ items: [item] }));
    await mkdir(path.join(directory, "system"));
    const document = { files: [{ path: "DESIGN.md", content: "Quiet and even." }] };
    await writeFile(
      path.join(directory, "system", "plain.json.gz"),
      gzipSync(JSON.stringify(document)),
    );

    const store = createFilePresetStore({ directory });
    const detail = await store.get("system", "plain");

    expect(JSON.stringify(detail)).toContain("Quiet and even.");
  });
});
