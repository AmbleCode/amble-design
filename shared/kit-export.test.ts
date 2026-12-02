import { describe, expect, test } from "vitest";
import {
  buildKitArchive,
  kitArchiveReadme,
  kitBundlePaths,
  kitDesignTitle,
  kitReferenceBrief,
} from "./kit-export";

const SYSTEM_FILES = [
  "DESIGN.md",
  "USAGE.md",
  "manifest.json",
  "tokens.css",
  "design-tokens.json",
  "components.html",
  "components.manifest.json",
  "system/kit.html",
  "system/kit.dark.html",
  "preview/colors.html",
];

describe("kitBundlePaths", () => {
  test("keeps the selected kit first and adds its tokens and docs", () => {
    expect(kitBundlePaths(SYSTEM_FILES, "system/kit.dark.html")).toEqual([
      "system/kit.dark.html",
      "system/kit.html",
      "components.html",
      "components.manifest.json",
      "tokens.css",
      "design-tokens.json",
      "manifest.json",
      "DESIGN.md",
      "USAGE.md",
    ]);
  });

  test("falls back to components.html when a system has no system/kit.html", () => {
    expect(kitBundlePaths(["components.html", "tokens.css"], "components.html")).toEqual([
      "components.html",
      "tokens.css",
    ]);
  });

  test("keeps the selected kit even when the file list is incomplete", () => {
    expect(kitBundlePaths([], "system/kit.html")).toEqual(["system/kit.html"]);
  });

  test("does not include preview pages or unrelated files", () => {
    expect(kitBundlePaths(SYSTEM_FILES, "system/kit.html")).not.toContain("preview/colors.html");
  });
});

describe("kitDesignTitle", () => {
  test("names a light kit and a dark kit", () => {
    expect(kitDesignTitle("Stripe", "system/kit.html")).toBe("Stripe kit");
    expect(kitDesignTitle("Stripe", "components.html")).toBe("Stripe kit");
    expect(kitDesignTitle("Stripe", "system/kit.dark.html")).toBe("Stripe dark kit");
  });
});

describe("kitReferenceBrief", () => {
  test("names the preset and the files an agent should read", () => {
    const text = kitReferenceBrief({
      systemId: "stripe",
      systemName: "Stripe",
      kitPath: "system/kit.html",
    });
    expect(text).toContain("Use the Stripe design system");
    expect(text).toContain('id "stripe"');
    expect(text).toContain("system/kit.html");
    expect(text).toContain("tokens.css");
    expect(text).toContain("DESIGN.md");
  });
});

describe("kitArchiveReadme", () => {
  test("names the source, licence and files", () => {
    const text = kitArchiveReadme({
      title: "Stripe kit",
      systemId: "stripe",
      license: "Apache-2.0",
      kitPath: "system/kit.html",
      files: ["system/kit.html", "tokens.css"],
      exportedAt: "2026-11-04",
    });
    expect(text).toContain("Stripe kit");
    expect(text).toContain("Source system: stripe");
    expect(text).toContain("Licence: Apache-2.0");
    expect(text).toContain("system/kit.html");
    expect(text).toContain("tokens.css");
    expect(text).toContain("2026-11-04");
  });
});

describe("buildKitArchive", () => {
  test("writes the kit files and a README into a ZIP", () => {
    const archive = buildKitArchive({
      title: "Stripe kit",
      systemId: "stripe",
      license: "Apache-2.0",
      kitPath: "system/kit.html",
      files: [
        { path: "system/kit.html", content: "<button>Pay</button>" },
        { path: "tokens.css", content: ":root{--brand:#635bff}" },
      ],
      now: new Date("2026-11-04T12:00:00Z"),
    });
    expect(Array.from(archive.bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(archive.files).toEqual(["system/kit.html", "tokens.css", "README.txt"]);
    const text = new TextDecoder().decode(archive.bytes);
    expect(text).toContain("<button>Pay</button>");
    expect(text).toContain("Source system: stripe");
  });

  test("drops duplicate paths instead of failing the archive", () => {
    const archive = buildKitArchive({
      title: "Kit",
      systemId: "kit",
      license: "",
      kitPath: "system/kit.html",
      files: [
        { path: "system/kit.html", content: "<p>one</p>" },
        { path: "system/kit.html", content: "<p>two</p>" },
      ],
    });
    expect(archive.files).toEqual(["system/kit.html", "README.txt"]);
  });

  test("refuses an empty kit", () => {
    expect(() =>
      buildKitArchive({
        title: "Kit",
        systemId: "kit",
        license: "",
        kitPath: "system/kit.html",
        files: [],
      }),
    ).toThrow(/LYRE_DESIGN_KIT_EMPTY/u);
  });
});
