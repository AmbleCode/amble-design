import { describe, expect, test } from "vitest";
import { htmlToMarkdown } from "./html-to-markdown";

describe("htmlToMarkdown", () => {
  test("converts headings, paragraphs, emphasis, links and images", () => {
    const md =
      htmlToMarkdown(`<!doctype html><html><head><title>Ignored</title><style>h1{color:red}</style>
      <script>var x = "<h1>no</h1>";</script></head><body>
      <h1>Build   apps</h1>
      <p>Run <strong>your</strong> project on <em>your computer</em> &amp; stream it.
         Visit <a href="https://lyre.test/docs?a=1&amp;b=2">the docs</a> or <a href="#top">top</a>.</p>
      <img src="https://lyre.test/a.png" alt="Logo (small)">
      <img src="data:image/png;base64,AAAA" alt="Inline art">
      <h2>Second</h2><p>line one<br>line two</p></body></html>`);
    expect(md).toBe(
      [
        "# Build apps",
        "Run **your** project on *your computer* & stream it. Visit [the docs](https://lyre.test/docs?a=1&b=2) or top.",
        "![Logo (small)](https://lyre.test/a.png) *[image: Inline art]*",
        "## Second",
        "line one  \nline two",
      ].join("\n\n") + "\n",
    );
    expect(md).not.toContain("Ignored");
    expect(md).not.toContain("color:red");
    expect(md).not.toContain("var x");
  });

  test("renders nested lists, quotes and code", () => {
    const md =
      htmlToMarkdown(`<ul><li>One<ul><li>Nested a</li><li>Nested b</li></ul></li><li>Two</li></ul>
      <ol start="3"><li>Third</li><li>Fourth</li></ol>
      <blockquote><p>Quoted text</p><p>More</p></blockquote>
      <pre><code class="language-ts">const a = 1 &lt; 2;\n  return a;</code></pre>
      <p>Use <code>npm i</code> and <code>a\`b</code>.</p>`);
    expect(md).toContain("- One\n  - Nested a\n  - Nested b\n- Two");
    expect(md).toContain("3. Third\n4. Fourth");
    expect(md).toContain("> Quoted text\n>\n> More");
    expect(md).toContain("```ts\nconst a = 1 < 2;\n  return a;\n```");
    expect(md).toContain("Use `npm i` and ``a`b``.");
  });

  test("renders tables as GitHub tables and tolerates unclosed cells", () => {
    const md = htmlToMarkdown(`<table><thead><tr><th>Plan<th>Price</tr></thead>
      <tbody><tr><td>Free<td>$0<tr><td>Pro | Team<td>$12</tbody></table>`);
    expect(md).toBe("| Plan | Price |\n| --- | --- |\n| Free | $0 |\n| Pro \\| Team | $12 |\n");
  });

  test("adds the title only when the document has no H1 and separates deck slides", () => {
    expect(htmlToMarkdown("<p>Body</p>", { title: "My design" })).toBe("# My design\n\nBody\n");
    expect(htmlToMarkdown("<h1>Own</h1>", { title: "My design" })).toBe("# Own\n");
    const deck = htmlToMarkdown(
      '<section class="slide"><h1>One</h1></section><section><h2>Two</h2></section><div class="slide"><p>Three</p></div>',
      { deck: true },
    );
    expect(deck).toBe("# One\n\n---\n\n## Two\n\n---\n\nThree\n");
  });

  test("skips hidden content and script-like links, and escapes markdown characters", () => {
    const md = htmlToMarkdown(
      `<p hidden>Secret</p><div style="display:none">Gone</div><p>1. not a list * and [brackets] snake_case _x_</p>
       <p><a href="javascript:alert(1)">Click</a></p><p># not heading</p>`,
    );
    expect(md).not.toContain("Secret");
    expect(md).not.toContain("Gone");
    expect(md).toContain("1\\. not a list \\* and \\[brackets\\] snake_case \\_x\\_");
    expect(md).toContain("Click");
    expect(md).not.toContain("javascript:");
    expect(md).toContain("\\# not heading");
  });

  test("keeps links around block content readable and handles malformed markup", () => {
    const md = htmlToMarkdown(
      '<a href="/x"><div><h3>Card title</h3><p>Card text</p></div></a><p>Unclosed <b>bold</p><p>next',
    );
    expect(md).toContain("### Card title");
    expect(md).toContain("Card text");
    expect(md).toContain("Unclosed **bold**");
    expect(md).toContain("next");
    expect(htmlToMarkdown("")).toBe("");
    expect(htmlToMarkdown("<script>only</script>")).toBe("");
    expect(htmlToMarkdown("a < b > c")).toContain("a \\< b > c");
  });

  test("survives very deep nesting", () => {
    const deep = `${"<div>".repeat(5000)}deep text${"</div>".repeat(5000)}`;
    expect(htmlToMarkdown(deep)).toContain("deep text");
  });
});
