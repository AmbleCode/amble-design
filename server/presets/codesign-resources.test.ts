import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  importCodesign,
  presetText,
  renameUpstream,
} from "../../scripts/presets-import-lib.mjs";

const templates = "apps/desktop/resources/templates";
let codesign = "";
let groups: Awaited<ReturnType<typeof importCodesign>>;

async function put(relative: string, content: string) {
  const file = path.join(codesign, relative);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
}

beforeAll(async () => {
  codesign = await mkdtemp(path.join(tmpdir(), "amble-codesign-"));
  await put("LICENSE", "MIT License\n\nCopyright (c) 2026 Someone\n");
  await put(
    `${templates}/scaffolds/manifest.json`,
    JSON.stringify({
      scaffolds: {
        reel: { description: "A reel.", path: "video/reel.jsx", category: "video" },
      },
    }),
  );
  await put(`${templates}/scaffolds/video/reel.jsx`, 'const by = "OPEN CODESIGN";\r\n');
  await put(
    `${templates}/design-skills/heroes.jsx`,
    "// when_to_use: Hero sections.\n// Two variants.\n\nconst A = 1;\n",
  );
  await put(
    `${templates}/skills/motion.md`,
    "---\nname: motion\ndescription: >\n  Moves things.\n---\n\nCall useFrame, then done(path).\n",
  );
  await put(
    `${templates}/brand-refs/manifest.json`,
    JSON.stringify({ brands: [{ slug: "acme", name: "Acme", path: "acme/DESIGN.md" }] }),
  );
  await put(
    `${templates}/brand-refs/acme/DESIGN.md`,
    "---\nname: Acme\ndescription: Acme reference.\n---\n",
  );
  groups = await importCodesign(codesign);
});

afterAll(async () => {
  await rm(codesign, { recursive: true, force: true });
});

describe("Open CoDesign resources", () => {
  test("turns snippets into scaffolds described by their when_to_use comment", () => {
    const heroes = groups.scaffold.presets.find((entry) => entry.preset.id === "heroes")!;
    expect(heroes.preset.summary).toBe("Hero sections. Two variants.");
    expect(heroes.preset.category).toBe("Component snippets");
    expect(heroes.modification).toContain("None");
  });

  test("replaces the upstream name and records that it did", () => {
    const reel = groups.scaffold.presets.find((entry) => entry.preset.id === "reel")!;
    expect(reel.preset.files[0].content).toBe('const by = "AMBLE DESIGN";\n');
    expect(reel.modification).toContain("replaced");
    expect(reel.preset.summary.startsWith("Needs a frame runtime")).toBe(true);
    expect(renameUpstream("Open CoDesign at codesign.local")).toBe("Amble Design at amble.local");
  });

  test("keeps the licence beside a method skill and notes what is missing here", () => {
    const [skill] = groups.skill.presets;
    expect(skill.preset.files.map((file) => file.path)).toEqual(["LICENSE", "SKILL.md"]);
    const body = skill.preset.files[1].content;
    expect(body.indexOf("> Amble Design note")).toBeGreaterThan(body.indexOf("name: motion"));
    expect(body).toContain("does not include the frame runtime");
    expect(body).toContain("get_design_preset");
  });

  test("adds brand references under their own ids", () => {
    const [brand] = groups.system.presets;
    expect(brand.preset.id).toBe("brand-acme");
    expect(brand.preset.name).toBe("Acme (brand reference)");
    expect(brand.preset.summary).toBe("Acme reference. Not affiliated with the brand owner.");
    const written = JSON.parse(presetText(brand, { repository: "r", commit: "c" })) as {
      source: { path: string };
    };
    expect(written.source.path).toBe(`${templates}/brand-refs/acme/DESIGN.md`);
  });
});
