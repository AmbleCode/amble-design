import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import {
  detectLicense,
  frontmatter,
  normaliseText,
  referencesLocalAsset,
  runImport,
} from "../../scripts/presets-import-lib.mjs";

// Each run writes a few hundred KB; give a loaded machine room.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const MIT = (holder: string | null) =>
  `MIT License\n\n${holder ? `Copyright (c) 2026 ${holder}\n\n` : ""}Permission is hereby granted, free of charge, to any person obtaining a copy of this software.\n`;
const APACHE =
  "                                 Apache License\n                           Version 2.0, January 2004\n";

let scratch = "";
let upstream = "";
let codesign = "";

async function put(root: string, file: string, content: string | Buffer) {
  const target = path.join(root, ...file.split("/"));
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
}

async function snapshot(root: string, relative = ""): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
    const next = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) Object.assign(result, await snapshot(root, next));
    else result[next] = await readFile(path.join(root, next), "utf8");
  }
  return result;
}

beforeAll(async () => {
  scratch = await mkdtemp(path.join(tmpdir(), "amble-import-"));
  upstream = path.join(scratch, "od");
  codesign = path.join(scratch, "cd");

  await put(upstream, "LICENSE", APACHE);
  // Design systems: one curated fixture with CRLF text, a binary and an oversize file; one
  // third-party package; the _schema folder is not a system.
  await put(upstream, "design-systems/_schema/manifest.schema.ts", "export {};");
  await put(
    upstream,
    "design-systems/acme/manifest.json",
    JSON.stringify({
      id: "acme",
      name: "Acme",
      category: "Test & Demo",
      description: "Acme system.",
      source: { type: "bundled", origin: "OpenDesign curated bundled fixture" },
    }),
  );
  await put(upstream, "design-systems/acme/DESIGN.md", "# Acme\r\n\r\nBody\r\n");
  await put(upstream, "design-systems/acme/tokens.css", ":root{--a:1}\r\n");
  await put(upstream, "design-systems/acme/system/kit.html", "<!doctype html><title>kit</title>");
  await put(upstream, "design-systems/acme/preview/logo.png", Buffer.from([137, 80, 78, 71]));
  await put(upstream, "design-systems/acme/source/huge.json", `"${"x".repeat(300_001)}"`);
  await put(
    upstream,
    "design-systems/thirdy/manifest.json",
    JSON.stringify({
      id: "thirdy",
      name: "Thirdy",
      category: "Test & Demo",
      description: "Third-party system.",
      source: { type: "bundled", origin: "https://github.com/someone/thirdy-style" },
    }),
  );
  await put(upstream, "design-systems/thirdy/DESIGN.md", "# Thirdy\n");

  // Skills.
  await put(
    upstream,
    "skills/design-md/SKILL.md",
    "---\nname: design-md\ndescription: |\n  Write a DESIGN.md.\n  Second line.\n---\nBody\n",
  );
  await put(
    upstream,
    "skills/good-mit/SKILL.md",
    "---\nname: good-mit\ndescription: A good skill\n---\n",
  );
  await put(upstream, "skills/good-mit/LICENSE", MIT("Alice Example"));
  await put(upstream, "skills/good-mit/references/more.md", "# More\n");
  await put(upstream, "skills/good-mit/shot.png", Buffer.from([1, 2, 3]));
  await put(upstream, "skills/no-holder/SKILL.md", "---\nname: no-holder\n---\n");
  await put(upstream, "skills/no-holder/LICENSE", MIT(null));
  await put(upstream, "skills/no-license/SKILL.md", "---\nname: no-license\n---\n");
  await put(upstream, "skills/web-clone/SKILL.md", "---\nname: web-clone\n---\n");
  await put(upstream, "skills/web-clone/LICENSE", MIT("Jane"));
  await put(upstream, "skills/apache-skill/SKILL.md", "---\nname: apache-skill\n---\n");
  await put(upstream, "skills/apache-skill/LICENSE.txt", APACHE);
  await put(upstream, "skills/weird/SKILL.md", "---\nname: weird\n---\n");
  await put(upstream, "skills/weird/LICENSE", "All rights reserved.\n");

  // Templates.
  await put(
    upstream,
    "design-templates/small/SKILL.md",
    "---\nname: small\ndescription: A small template\nod:\n  mode: prototype\n  scenario: hr\n---\n",
  );
  await put(upstream, "design-templates/small/example.html", "<!doctype html><h1>hi</h1>");
  await put(upstream, "design-templates/small/LICENSE", MIT("Bob"));
  await put(upstream, "design-templates/small/hero.jpg", Buffer.from([9, 9]));
  await put(upstream, "design-templates/linked/SKILL.md", "---\nname: linked\n---\n");
  await put(
    upstream,
    "design-templates/linked/example.html",
    '<link rel="stylesheet" href="app.css">',
  );
  await put(upstream, "design-templates/big/SKILL.md", "---\nname: big\n---\n");
  await put(upstream, "design-templates/big/example.html", "x".repeat(160 * 1024));

  // Craft docs.
  await put(upstream, "craft/color.md", "# Color craft rules\r\n\r\nUse tokens.\r\n");
  await put(upstream, "craft/FUTURE_SECTIONS.md", "# Future\n\nPlanned.\n");

  // Scaffolds.
  const scaffolds = "apps/desktop/resources/templates/scaffolds";
  await put(
    codesign,
    `${scaffolds}/manifest.json`,
    JSON.stringify({
      scaffolds: {
        "demo-frame": {
          description: "A demo frame.",
          path: "../frames/demo.jsx",
          category: "device-frame",
        },
        toast: { description: "Toast.", path: "ui-primitives/toast.jsx", category: "ui-primitive" },
      },
    }),
  );
  await put(
    codesign,
    "apps/desktop/resources/templates/frames/demo.jsx",
    "export const A = 1;\r\n",
  );
  await put(codesign, `${scaffolds}/ui-primitives/toast.jsx`, "export const T = 1;\n");
});

afterAll(async () => {
  await rm(scratch, { recursive: true, force: true });
});

describe("importer", () => {
  test("is deterministic: two runs produce identical bytes", async () => {
    const first = path.join(scratch, "out-1");
    const second = path.join(scratch, "out-2");
    await runImport({ source: upstream, codesign, out: first });
    await runImport({ source: upstream, codesign, out: second });
    const a = await snapshot(first);
    const b = await snapshot(second);
    expect(Object.keys(a).sort()).toEqual(Object.keys(b).sort());
    for (const key of Object.keys(a)) expect(b[key]).toBe(a[key]);
  });

  test("imports systems, craft and scaffolds and normalises line endings", async () => {
    const out = path.join(scratch, "out-3");
    const result = await runImport({ source: upstream, codesign, out });
    expect(result.counts).toEqual({ system: 2, skill: 3, template: 2, craft: 2, scaffold: 2 });

    const acme = JSON.parse(await readFile(path.join(out, "system", "acme.json"), "utf8"));
    expect(acme.category).toBe("Test & Demo");
    expect(acme.license).toBe("Apache-2.0");
    expect(acme.entry).toBe("system/kit.html");
    expect(acme.files.map((file: { path: string }) => file.path)).toEqual([
      "DESIGN.md",
      "manifest.json",
      "system/kit.html",
      "tokens.css",
    ]);
    expect(acme.files[0].content).toBe("# Acme\n\nBody\n");
    expect(acme.modification).toContain("None");

    const thirdy = JSON.parse(await readFile(path.join(out, "system", "thirdy.json"), "utf8"));
    expect(thirdy.license).toBe("MIT");
    expect(thirdy.entry).toBe("DESIGN.md");

    const frame = JSON.parse(await readFile(path.join(out, "scaffold", "demo-frame.json"), "utf8"));
    expect(frame.license).toBe("MIT");
    expect(frame.category).toBe("Device frames");
    expect(frame.entry).toBe("demo.jsx");
    expect(frame.source.repository).toContain("open-codesign");
    expect(frame.modification).toContain("None");

    const craft = JSON.parse(await readFile(path.join(out, "craft", "color.json"), "utf8"));
    expect(craft.files[0].content).not.toContain("\r");
    const future = JSON.parse(
      await readFile(path.join(out, "craft", "future-sections.json"), "utf8"),
    );
    expect(future.id).toBe("future-sections");
  });

  test("records dropped binaries and oversize files in provenance", async () => {
    const out = path.join(scratch, "out-4");
    await runImport({ source: upstream, codesign, out });
    const provenance = JSON.parse(await readFile(path.join(out, "provenance.json"), "utf8"));
    const acme = provenance.systems.find((entry: { id: string }) => entry.id === "acme");
    expect(acme.droppedBinary).toEqual(["preview/logo.png"]);
    expect(acme.droppedOversize).toEqual([{ path: "source/huge.json", chars: 300_003 }]);
    expect(acme.sha256).toMatch(/^[a-f0-9]{64}$/u);
  });

  test("bundles only verified skills and explains every skip", async () => {
    const out = path.join(scratch, "out-5");
    await runImport({ source: upstream, codesign, out });
    const provenance = JSON.parse(await readFile(path.join(out, "provenance.json"), "utf8"));
    expect(provenance.skills.map((skill: { id: string }) => skill.id)).toEqual([
      "apache-skill",
      "design-md",
      "good-mit",
    ]);
    const good = provenance.skills.find((skill: { id: string }) => skill.id === "good-mit");
    expect(good.copyright).toBe("Copyright (c) 2026 Alice Example");
    expect(good.files).toEqual(["LICENSE", "SKILL.md", "references/more.md"]);
    expect(good.droppedBinary).toEqual(["shot.png"]);

    const skipped = Object.fromEntries(
      provenance.skippedSkills.map((skill: { id: string; reason: string }) => [
        skill.id,
        skill.reason,
      ]),
    );
    expect(Object.keys(skipped).sort()).toEqual(["no-holder", "no-license", "web-clone", "weird"]);
    expect(skipped["no-license"]).toContain("no LICENSE file");
    expect(skipped["no-holder"]).toContain("no copyright holder");
    expect(skipped["web-clone"]).toContain("Chrome");
    expect(skipped.weird).toContain("not recognisably");
    expect(provenance.upstreamCounts.skills).toBe(7);

    const design = JSON.parse(await readFile(path.join(out, "skill", "design-md.json"), "utf8"));
    expect(design.summary).toBe("Write a DESIGN.md. Second line.");
  });

  test("applies the template text cap, keeps MIT LICENSE files, and flags local assets", async () => {
    const out = path.join(scratch, "out-6");
    await runImport({ source: upstream, codesign, out });
    const provenance = JSON.parse(await readFile(path.join(out, "provenance.json"), "utf8"));
    expect(provenance.skippedTemplates).toEqual([
      {
        id: "big",
        bytes: 160 * 1024 + "---\nname: big\n---\n".length,
        reason: "text files exceed the size cap",
      },
    ]);
    const small = JSON.parse(await readFile(path.join(out, "template", "small.json"), "utf8"));
    expect(small.license).toBe("MIT");
    expect(small.category).toBe("HR");
    expect(small.creatable).toBe(true);
    expect(small.files.map((file: { path: string }) => file.path)).toContain("LICENSE");
    const linked = JSON.parse(await readFile(path.join(out, "template", "linked.json"), "utf8"));
    expect(linked.creatable).toBe(false);
  });

  test("the index lists metadata only and matches the preset files", async () => {
    const out = path.join(scratch, "out-7");
    await runImport({ source: upstream, codesign, out });
    const index = JSON.parse(await readFile(path.join(out, "index.json"), "utf8"));
    expect(index.items).toHaveLength(11);
    for (const item of index.items) {
      expect(item).not.toHaveProperty("files");
      const doc = JSON.parse(await readFile(path.join(out, item.kind, `${item.id}.json`), "utf8"));
      expect(doc.fileCount).toBe(item.fileCount);
      expect(doc.files).toHaveLength(item.fileCount);
    }
    expect(index.categories.system["Test & Demo"]).toBe(2);
  });
});

describe("importer helpers", () => {
  test("reads top-level and od: frontmatter, including block scalars", () => {
    const meta = frontmatter(
      "---\r\nname: x\r\ndescription: |\r\n  one\r\n  two\r\nod:\r\n  mode: deck\r\n  scenario: sales\r\n  preview:\r\n    type: html\r\nother: y\r\n---\r\n",
    );
    expect(meta.top.name).toBe("x");
    expect(meta.top.description).toBe("one two");
    expect(meta.top.other).toBe("y");
    expect(meta.od).toMatchObject({ mode: "deck", scenario: "sales" });
  });

  test("detects MIT, Apache-2.0 and unknown licences", () => {
    expect(detectLicense(MIT("Zed"))).toEqual({ license: "MIT", holder: "Copyright (c) 2026 Zed" });
    expect(detectLicense(MIT(null))).toEqual({ license: "MIT", holder: null });
    expect(detectLicense(APACHE).license).toBe("Apache-2.0");
    expect(detectLicense("Proprietary.").license).toBeNull();
  });

  test("normalises CRLF and spots local asset references", () => {
    expect(normaliseText("a\r\nb\r\n")).toBe("a\nb\n");
    expect(referencesLocalAsset('<img src="a.png">')).toBe(true);
    expect(referencesLocalAsset('<img src="https://x/a.png"><a href="#top">')).toBe(false);
    expect(referencesLocalAsset('<div style="background:url(a.png)">')).toBe(true);
  });
});
