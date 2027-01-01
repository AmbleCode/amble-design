/**
 * Inherited from Open CoDesign (OpenCoworkAI/open-codesign):
 * packages/exporters/src/zip.test.ts ("rejects asset paths that escape the staging directory
 * (zip-slip)") at commit 88aaf2aac5741b3b2da0d27fce79a6baa46dde15. Copyright (c) 2026
 * OpenCoworkAI Contributors. MIT License; full text in ../LICENSE-open-codesign. See
 * docs/test-inheritance.md.
 *
 * Adapted: Amble's `createZip` (./zip) is a dependency-free STORE writer that throws
 * `LYRE_DESIGN_ZIP_PATH_INVALID` where upstream's `exportZip` throws `EXPORTER_ZIP_UNSAFE_PATH`.
 * The same four hostile paths are used, and `safeZipPath` is checked directly.
 */
import { describe, expect, it } from "vitest";
import { createZip, safeZipPath } from "./zip";

const hostile = [
  "../escape.txt",
  "assets/../../escape.txt",
  "..\\..\\etc\\passwd",
  "assets\\..\\..\\escape.txt",
];

describe("zip-slip (upstream exportZip case)", () => {
  it.each(hostile)("createZip rejects an asset path that escapes the archive: %s", (path) => {
    expect(() => createZip([{ path: "index.html", data: "<p>x</p>" }, { path, data: "pwn" }])).toThrow(
      /LYRE_DESIGN_ZIP_PATH_INVALID/u,
    );
  });

  it.each(hostile)("safeZipPath rejects %s, including Windows separators on any platform", (path) => {
    expect(() => safeZipPath(path)).toThrow(/LYRE_DESIGN_ZIP_PATH_INVALID/u);
  });

  it("still accepts nested relative asset paths", () => {
    expect(safeZipPath("assets/images/logo.svg")).toBe("assets/images/logo.svg");
    expect(safeZipPath("assets\\images\\logo.svg")).toBe("assets/images/logo.svg");
  });
});
