import { describe, expect, test } from "vitest";
import { checkAccessibility, contrastRatio } from "./a11y";

const codes = (html: string) => checkAccessibility(html).findings.map((item) => item.code);

describe("contrastRatio", () => {
  test("matches WCAG reference values", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
    expect(contrastRatio("rgba(0,0,0,0.5)", "#fff")).toBeNull();
  });
});

describe("checkAccessibility", () => {
  test("a well formed page has no findings", () => {
    const html = `<!doctype html><html lang="en"><head><title>T</title></head><body><main><h1>Hi</h1><h2>Sub</h2>
      <img src="a.png" alt="A cat"><a href="/x">Read</a><label for="n">Name</label><input id="n"></main></body></html>`;
    expect(checkAccessibility(html).findings).toEqual([]);
  });

  test("finds missing names, labels, language and zoom blocking", () => {
    const found =
      codes(`<html><head><meta name="viewport" content="width=device-width, user-scalable=no"></head><body>
      <h1>A</h1><h3>C</h3><img src="a.png"><a href="/"></a><button></button><input type="text">
      <h2 id="x">x</h2><p id="x">dup</p></body></html>`);
    for (const code of [
      "html-lang",
      "document-title",
      "meta-viewport",
      "heading-order",
      "image-alt",
      "link-name",
      "button-name",
      "form-label",
      "duplicate-id",
    ]) {
      expect(found).toContain(code);
    }
  });

  test("accepts decorative images, wrapped labels and aria names", () => {
    const html = `<html lang="en"><head><title>x</title></head><body><main><h1>x</h1><img alt="" src="a">
      <label>Email <input></label><button aria-label="Close"></button><a href="/" aria-label="Home"></a></main></body></html>`;
    expect(checkAccessibility(html).findings).toEqual([]);
  });

  test("checks contrast from style rules, inline styles, variables and inheritance", () => {
    const html = `<html lang="en"><head><title>x</title><style>
      :root{--muted:#aaaaaa}
      body{background:#ffffff}
      .note{color:var(--muted)}
      .hero{background-color:#222222;color:#333333}
      .big{font-size:30px;color:#777777}
      </style></head><body><main><h1>x</h1>
      <p class="note">low</p>
      <div class="hero"><span>dark on dark</span></div>
      <p class="big">large</p>
      <p style="color:#000000;background:#ffffff">fine</p></main></body></html>`;
    const report = checkAccessibility(html);
    const contrast = report.findings.filter((item) => item.code === "color-contrast");
    expect(contrast.map((item) => item.path)).toEqual([
      "html > body > main > p:nth-of-type(1)",
      "html > body > main > div > span",
    ]);
    expect(contrast[0].message).toContain("4.5:1");
    expect(report.summary.contrastChecked).toBe(4);
  });

  test("skips what it cannot resolve instead of guessing", () => {
    const report = checkAccessibility(
      `<html lang="en"><head><title>x</title></head><body><main><h1>x</h1><div style="background:linear-gradient(red,blue);color:#fff">hi</div></main></body></html>`,
    );
    expect(report.findings.some((item) => item.code === "color-contrast")).toBe(false);
    expect(report.summary.contrastSkipped).toBe(1);
    expect(report.limits).toMatch(/does not make a design accessible/u);
  });
});
