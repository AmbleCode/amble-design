import { describe, expect, test } from "vitest";
import { designFileKind } from "./file-kind";

describe("designFileKind", () => {
  test.each([
    ["index.html", "html"],
    ["page.htm", "html"],
    ["App.jsx", "jsx"],
    ["App.tsx", "tsx"],
    ["styles/site.css", "css"],
    ["a.js", "js"],
    ["a.mjs", "js"],
    ["a.cjs", "js"],
    ["README.md", "markdown"],
    ["notes.markdown", "markdown"],
    ["brief.pdf", "pdf"],
    ["deck.pptx", "document"],
    ["sheet.xlsx", "document"],
    ["letter.docx", "document"],
    ["photo.JPG", "image"],
    ["logo.svg", "image"],
    ["pic.webp", "image"],
    ["clip.mp4", "video"],
    ["clip.webm", "video"],
    ["song.mp3", "audio"],
    ["song.wav", "audio"],
    ["data.json", "text"],
    ["data.csv", "text"],
    ["types.ts", "text"],
    ["notes.txt", "text"],
  ])("%s is %s", (path, kind) => {
    expect(designFileKind(path)).toBe(kind);
  });

  test("DESIGN.md is the design system at the root or in a folder, in any case", () => {
    expect(designFileKind("DESIGN.md")).toBe("design-system");
    expect(designFileKind("design.md")).toBe("design-system");
    expect(designFileKind("system/Design.MD")).toBe("design-system");
  });

  test("only a file named exactly design.md is the design system", () => {
    expect(designFileKind("my-design.md")).toBe("markdown");
    expect(designFileKind("design.md.txt")).toBe("text");
  });

  test("unknown or missing extensions are assets", () => {
    expect(designFileKind("font.woff2")).toBe("asset");
    expect(designFileKind("Makefile")).toBe("asset");
    expect(designFileKind("")).toBe("asset");
    expect(designFileKind("archive.zip")).toBe("asset");
  });

  test("the extension must end the name", () => {
    expect(designFileKind("a.html.bak")).toBe("asset");
    expect(designFileKind("a.tsx.map")).toBe("asset");
  });
});
