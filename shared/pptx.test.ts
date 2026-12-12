import { describe, expect, test } from "vitest";
import { createPptx } from "./pptx";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const slides = (count: number) => Array.from({ length: count }, () => ({ png, alt: "" }));

describe("createPptx", () => {
  test("writes one slide part, relationship and picture per slide", () => {
    const bytes = createPptx(
      [
        { png, alt: 'A "quoted" <title>' },
        { png, alt: "Two" },
      ],
      { width: 1280, height: 720 },
    );
    const all = text(bytes);
    for (const part of [
      "[Content_Types].xml",
      "ppt/presentation.xml",
      "ppt/slides/slide1.xml",
      "ppt/slides/slide2.xml",
      "ppt/media/image2.png",
      "ppt/slideLayouts/slideLayout1.xml",
    ]) {
      expect(all).toContain(part);
    }
    expect(all).toContain('cx="12192000" cy="6858000"');
    expect(all).toContain("A &quot;quoted&quot; &lt;title&gt;");
    expect(all).not.toContain("slide3.xml");
    expect(bytes[0]).toBe(0x50);
  });

  test("rejects zero and too many slides", () => {
    expect(() => createPptx([], { width: 10, height: 10 })).toThrow("LYRE_DESIGN_PPTX_LIMIT");
    expect(() => createPptx(slides(201), { width: 10, height: 10 })).toThrow(
      "LYRE_DESIGN_PPTX_LIMIT",
    );
  });
});
