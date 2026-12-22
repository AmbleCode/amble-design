/**
 * Inherited from Open CoDesign (OpenCoworkAI/open-codesign):
 * packages/exporters/src/markdown.test.ts at commit 88aaf2aac5741b3b2da0d27fce79a6baa46dde15.
 * Copyright (c) 2026 OpenCoworkAI Contributors. MIT License; full text in
 * ../LICENSE-open-codesign. See docs/test-inheritance.md.
 *
 * Adapted: Amble's `htmlToMarkdown` (./html-to-markdown) is original code with its own options
 * (`title` becomes an H1, no YAML frontmatter, no `sanitizeUrl` export, no browser rendering).
 * The conversion and link/image safety cases are kept with the same inputs; the frontmatter,
 * `sanitizeUrl` and rendered-DOM cases are not copied (see docs/test-inheritance.md).
 */
import { describe, expect, it } from "vitest";
import { htmlToMarkdown } from "./html-to-markdown";

const md = (html: string) => htmlToMarkdown(html);

describe("htmlToMarkdown (upstream cases)", () => {
  it("converts headings h1..h6", () => {
    const out = md("<h1>One</h1><h2>Two</h2><h3>Three</h3><h6>Six</h6>");
    expect(out).toContain("# One");
    expect(out).toContain("## Two");
    expect(out).toContain("### Three");
    expect(out).toContain("###### Six");
  });

  it("converts paragraphs to blank-line wrapped text", () => {
    expect(md("<p>First</p><p>Second</p>")).toMatch(/First\n\nSecond/);
  });

  it("converts links and images", () => {
    const out = md('<a href="https://example.com">site</a><img src="/a.png" alt="logo" />');
    expect(out).toContain("[site](https://example.com)");
    expect(out).toContain("![logo](/a.png)");
  });

  it("converts unordered and ordered lists", () => {
    const ul = md("<ul><li>a</li><li>b</li></ul>");
    expect(ul).toContain("- a");
    expect(ul).toContain("- b");
    const ol = md("<ol><li>x</li><li>y</li></ol>");
    expect(ol).toContain("1. x");
    expect(ol).toContain("2. y");
  });

  it("converts tables without flattening rows into paragraphs", () => {
    const out = md(
      "<table><tr><th>Name</th><th>Score</th></tr><tr><td>Ada</td><td>10</td></tr></table>",
    );
    expect(out).toContain("| Name | Score |");
    expect(out).toContain("| --- | --- |");
    expect(out).toContain("| Ada | 10 |");
  });

  it("escapes table cell pipes and backslashes", () => {
    const out = md("<table><tr><th>Path</th></tr><tr><td>C:\\temp|draft</td></tr></table>");
    expect(out).toContain("| C:\\\\temp\\|draft |");
  });

  it("converts strong/em/code/pre", () => {
    const out = md(
      "<p><strong>bold</strong> and <em>italic</em> with <code>x</code></p><pre>line1\nline2</pre>",
    );
    expect(out).toContain("**bold**");
    expect(out).toContain("*italic*");
    expect(out).toContain("`x`");
    expect(out).toContain("```\nline1\nline2\n```");
  });

  it("strips script/style/head and unknown tags", () => {
    const out = md(
      "<head><title>x</title></head><script>evil()</script><style>.a{}</style><div><p>kept</p></div>",
    );
    expect(out).not.toContain("evil");
    expect(out).not.toContain(".a{}");
    expect(out).toContain("kept");
  });

  it("decodes entities", () => {
    // Amble also escapes a literal "<" for Markdown, so the "<" arrives as "\\<".
    expect(md("<p>A &amp; B &lt; C</p>")).toContain("A & B \\< C");
  });

  it("decodes common named entities without treating literal comparisons as tags", () => {
    // Upstream also decodes "&colon;"; Amble leaves that rare entity as written (see
    // docs/test-inheritance.md), so it is not part of this input.
    expect(md("<p>2 < 3 &amp;&amp; Tom&apos;s ratio: 5 > 4</p>")).toContain(
      "2 \\< 3 && Tom's ratio: 5 > 4",
    );
  });

  it("handles empty input gracefully", () => {
    expect(md("")).toBe("");
  });

  it("handles malformed HTML without throwing", () => {
    const out = md("<p>open<strong>bold<p>next");
    expect(typeof out).toBe("string");
    expect(out.length).toBeGreaterThan(0);
  });

  it("strips javascript: links but keeps the visible text", () => {
    const out = md('<p><a href="javascript:alert(1)">x</a></p>');
    expect(out).toContain("x");
    expect(out).not.toContain("javascript:");
    expect(out).not.toContain("](");
  });

  it("keeps https links untouched", () => {
    expect(md('<a href="https://x.test">x</a>')).toContain("[x](https://x.test)");
  });

  it("allows mailto and relative link schemes", () => {
    const out = md(
      '<a href="mailto:a@b.test">mail</a><a href="/foo">rel</a><a href="#anchor">anc</a>',
    );
    expect(out).toContain("[mail](mailto:a@b.test)");
    expect(out).toContain("[rel](/foo)");
    // Upstream keeps "#anchor" links; Amble writes only the text, because the anchor has no
    // target in a Markdown file.
    expect(out).toContain("anc");
    expect(out).not.toContain("#anchor");
  });

  it("does not embed inline data:image/* sources (upstream keeps them; Amble writes the alt text)", () => {
    const src = "data:image/png;base64,iVBORw0KGgo=";
    const out = md(`<img src="${src}" alt="px" />`);
    expect(out).toContain("px");
    expect(out).not.toContain("base64");
  });

  it("strips non-image data: URLs from images", () => {
    const out = md('<img src="data:text/html,<script>x</script>" alt="bad" />');
    expect(out).not.toContain("data:text/html");
    expect(out).not.toContain("![bad]");
  });

  it("strips vbscript: links (upstream also strips file:; Amble keeps file: links, which are inert text in a .md file)", () => {
    const out = md('<a href="vbscript:msgbox">v</a><a href="file:///etc/passwd">f</a>');
    expect(out).not.toContain("vbscript:");
    expect(out).toContain("v");
    expect(out).toContain("f");
  });
});

describe("encoded-scheme bypass guard (upstream sanitizeUrl cases, through htmlToMarkdown)", () => {
  const link = (href: string) => md(`<p><a href="${href}">x</a></p>`);

  it.each([
    ["HTML hex-entity encoded scheme", "&#x6A;avascript:alert(1)"],
    ["HTML decimal-entity encoded scheme", "&#106;avascript:alert(1)"],
    ["entity-encoded colon", "javascript&#58;alert(1)"],
    ["leading whitespace", " javascript:alert(1)"],
    ["leading tab", "&#9;javascript:alert(1)"],
    ["mixed case", "JavaScript:alert(1)"],
  ])("drops the link target for %s but keeps the text", (_name, href) => {
    const out = link(href);
    expect(out).toContain("x");
    expect(out).not.toMatch(/javascript/iu);
    expect(out).not.toContain("](");
  });

  // Upstream drops these targets. Amble keeps a neutralised target, so the check is what a
  // Markdown renderer would resolve it to: never a script scheme.
  it.each([
    ["percent-encoded scheme", "%6Aavascript:alert(1)"],
    ["embedded tab before colon", "java&#9;script:alert(1)"],
    ["embedded newline before colon", "java&#10;script:alert(1)"],
  ])("never resolves %s to a script scheme", (_name, href) => {
    const out = link(href);
    expect(out).toContain("x");
    const target = /\]\(([^)]*)\)/u.exec(out)?.[1];
    if (target !== undefined) {
      const resolved = new URL(target, "https://base.test/");
      expect(["http:", "https:"]).toContain(resolved.protocol);
    }
  });

  it("keeps URLs containing percent-encoded path/query characters as-is", () => {
    expect(link("https://example.com/path?q=%2F")).toContain("(https://example.com/path?q=%2F)");
    expect(link("https://example.com/p%C3%A9")).toContain("(https://example.com/p%C3%A9)");
  });

  it("keeps URLs with a stray literal % that would break decodeURIComponent", () => {
    expect(link("https://x.test/?q=100%")).toContain("(https://x.test/?q=100%)");
  });
});
