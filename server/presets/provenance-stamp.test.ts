import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { formatProvenance, stampPresets } from "../../scripts/presets-stamp-lib.mjs";

const roots: string[] = [];

/** A minimal catalogue: one preset kind with one file, so the stamp path is exercised exactly. */
function fixture(): string {
  const root = mkdtempSync(path.join(tmpdir(), "amble-preset-stamp-"));
  roots.push(root);
  const presets = path.join(root, "presets");
  mkdirSync(path.join(presets, "system"), { recursive: true });
  for (const kind of ["skill", "template", "craft", "scaffold"])
    mkdirSync(path.join(presets, kind), { recursive: true });
  const preset = {
    schema: "amble-design-preset/1",
    id: "demo",
    kind: "system",
    name: "Demo",
    summary: "Demo system.",
    license: "Apache-2.0",
    category: "Clean",
    fileCount: 1,
    entry: "DESIGN.md",
    creatable: false,
    source: {
      repository: "https://github.com/example/demo",
      commit: "a".repeat(40),
      path: "design-systems/demo",
    },
    modification: "None.",
    files: [{ path: "DESIGN.md", mediaType: "text/markdown", content: "# Demo\n" }],
  };
  const presetText = `${JSON.stringify(preset, null, 2)}\n`;
  writeFileSync(path.join(presets, "system", "demo.json"), presetText, "utf8");
  writeFileSync(
    path.join(presets, "index.json"),
    `${JSON.stringify(
      {
        schema: "amble-design-preset-index/1",
        counts: { system: 1, skill: 0, template: 0, craft: 0, scaffold: 0 },
        categories: { system: { Clean: 1 } },
        items: [
          {
            id: "demo",
            kind: "system",
            name: "Demo",
            summary: "Demo system.",
            license: "Apache-2.0",
            category: "Clean",
            fileCount: 1,
            entry: "DESIGN.md",
            creatable: false,
            bytes: 1,
          },
        ],
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  writeFileSync(
    path.join(presets, "provenance.json"),
    formatProvenance({
      source: "https://github.com/example/demo",
      commit: "a".repeat(40),
      license: "Apache-2.0",
      importedAt: "2026-12-07",
      sources: [
        {
          name: "Demo",
          repository: "https://github.com/example/demo",
          commit: "a".repeat(40),
          license: "Apache-2.0",
          catalogue: ["design-systems"],
        },
      ],
      systems: [
        {
          id: "demo",
          license: "Apache-2.0",
          files: ["DESIGN.md"],
          sha256: "0".repeat(64),
          bytes: 1,
        },
      ],
      skills: [],
      templates: [],
      craft: [],
      scaffolds: [],
    }),
    "utf8",
  );
  return presets;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("preset provenance stamp", () => {
  test("check mode reports a stale digest without writing", async () => {
    const presetsDir = fixture();
    const result = await stampPresets({ presetsDir, check: true, write: false });
    expect(result.stale).toBe(true);
    expect(result.changes.map((change) => change.id)).toEqual(["demo"]);
    expect(
      JSON.parse(readFileSync(path.join(presetsDir, "provenance.json"), "utf8")).systems[0].sha256,
    ).toBe("0".repeat(64));
  });

  test("stamping derives the digest from the file bytes and is idempotent", async () => {
    const presetsDir = fixture();
    const first = await stampPresets({ presetsDir, write: true });
    expect(first.changes).toHaveLength(1);
    const presetText = readFileSync(path.join(presetsDir, "system", "demo.json"), "utf8");
    const provenance = JSON.parse(readFileSync(path.join(presetsDir, "provenance.json"), "utf8"));
    expect(provenance.systems[0].bytes).toBe(Buffer.byteLength(presetText, "utf8"));
    expect(provenance.systems[0].sha256).toMatch(/^[a-f0-9]{64}$/u);
    const index = JSON.parse(readFileSync(path.join(presetsDir, "index.json"), "utf8"));
    expect(index.items[0].bytes).toBe(Buffer.byteLength(presetText, "utf8"));

    const second = await stampPresets({ presetsDir, check: true, write: false });
    expect(second.stale).toBe(false);
    expect(second.changes).toEqual([]);
  });

  test("refuses to invent provenance for a file that has no entry", async () => {
    const presetsDir = fixture();
    writeFileSync(path.join(presetsDir, "system", "extra.json"), "{}\n", "utf8");
    await expect(stampPresets({ presetsDir, check: true, write: false })).rejects.toThrow(
      /disagree/u,
    );
  });

  test("refuses to stamp over metadata the index and the wrapper disagree on", async () => {
    const presetsDir = fixture();
    const index = JSON.parse(readFileSync(path.join(presetsDir, "index.json"), "utf8"));
    index.items[0].name = "Renamed in the index only";
    writeFileSync(
      path.join(presetsDir, "index.json"),
      `${JSON.stringify(index, null, 2)}\n`,
      "utf8",
    );
    await expect(stampPresets({ presetsDir, check: true, write: false })).rejects.toThrow(
      /index name/u,
    );
  });
});
