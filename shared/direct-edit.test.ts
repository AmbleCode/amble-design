import { describe, expect, test } from "vitest";
import {
  DIRECT_EDIT_ERROR,
  DIRECT_EDIT_NOT_FOUND,
  DIRECT_EDIT_STALE,
  DirectEditError,
  applyDirectEdits,
  mergeInlineStyle,
  parseInlineStyle,
  resolveSelector,
  styleValueProblem,
  type DirectEdit,
} from "./direct-edit";
import { allElements, scanHtml } from "./html-tree";

const DOC = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Page &amp; more</title>
<style>.a > .b { color: red } /* <p>not an element</p> */</style>
<script>if (a < b) { document.write("<h1>nope</h1>") }</script></head>
<body class="x">
<!-- <div>commented</div> -->
<header id="top"><h1 class="title">Hello &amp; welcome</h1><p>Intro <b>bold</b> text</p></header>
<main>
  <section><h2>One</h2><p>First</p></section>
  <section><h2>Two</h2><p style="color: #111; margin-left: 4px">Second</p><img src="a.png" alt="old"></section>
  <ul><li>a<li>b<li>c</ul>
  <a href="/x" id="link">Go</a>
</main>
</body></html>`;

function run(edits: DirectEdit[], html = DOC): string {
  return applyDirectEdits(html, edits).html;
}

function refusal(edits: DirectEdit[], html = DOC): DirectEditError {
  try {
    applyDirectEdits(html, edits);
  } catch (error) {
    if (error instanceof DirectEditError) return error;
    throw error;
  }
  throw new Error("expected a refusal");
}

describe("html scanner", () => {
  test("ignores markup inside comments, scripts and styles", () => {
    const tags = allElements(scanHtml(DOC)).map((element) => element.tag);
    expect(tags).not.toContain("div");
    expect(tags.filter((tag) => tag === "h1")).toHaveLength(1);
    expect(tags.filter((tag) => tag === "p")).toHaveLength(3);
  });

  test("closes list items implicitly without nesting them", () => {
    const list = allElements(scanHtml(DOC)).find((element) => element.tag === "ul")!;
    expect(list.children.map((child) => child.tag)).toEqual(["li", "li", "li"]);
  });

  test("survives unterminated and garbage input", () => {
    expect(() => scanHtml("<div <<<p>text")).not.toThrow();
    expect(() => scanHtml('<a href="unterminated')).not.toThrow();
    expect(() => scanHtml("<script>never closed")).not.toThrow();
  });
});

describe("selector resolution", () => {
  const root = scanHtml(DOC);

  test("resolves id anchors and nth-of-type chains the way the preview runtime writes them", () => {
    expect(resolveSelector(root, "#top > h1")?.tag).toBe("h1");
    expect(resolveSelector(root, "body > main > section:nth-of-type(2) > h2")?.tag).toBe("h2");
    expect(resolveSelector(root, "body > main > ul > li:nth-of-type(3)")?.tag).toBe("li");
    expect(resolveSelector(root, "#link")?.tag).toBe("a");
  });

  test("accepts hand-written tag#id segments next to the runtime's own forms", () => {
    expect(resolveSelector(root, "body > main > a#link")?.tag).toBe("a");
    expect(resolveSelector(root, "header#top > h1")?.tag).toBe("h1");
    expect(resolveSelector(root, "div#top")).toBeNull();
    expect(resolveSelector(root, "body > main > a#nope")).toBeNull();
  });

  test("a document without html or body tags gets a virtual body", () => {
    const fragment = scanHtml("<h1>Hi</h1><p>there</p>");
    expect(resolveSelector(fragment, "body > p")?.tag).toBe("p");
    expect(resolveSelector(fragment, "body > h1")?.tag).toBe("h1");
  });

  test("returns null for anything it cannot place", () => {
    expect(resolveSelector(root, "body > nav")).toBeNull();
    expect(resolveSelector(root, "body > main > section")).toBeNull(); // two sections need an index
    expect(resolveSelector(root, "body > main > section:nth-of-type(3)")).toBeNull();
    expect(resolveSelector(root, "#missing")).toBeNull();
    expect(resolveSelector(root, "div.foo")).toBeNull();
    expect(resolveSelector(root, "")).toBeNull();
    expect(resolveSelector(root, "body > h1 ~ p")).toBeNull();
  });

  test("a duplicate id is ambiguous and refused", () => {
    const duplicate = scanHtml('<div id="a">1</div><div id="a">2</div>');
    expect(resolveSelector(duplicate, "#a")).toBeNull();
  });

  test("decodes CSS escapes in ids", () => {
    const odd = scanHtml('<div id="1x"><p>t</p></div>');
    expect(resolveSelector(odd, "#\\31 x > p")?.tag).toBe("p");
  });
});

describe("text edits", () => {
  test("replaces only the element's text and escapes markup", () => {
    const out = run([
      {
        op: "text",
        selector: "#top > h1",
        tag: "h1",
        from: "Hello & welcome",
        text: "Fish & <chips>",
      },
    ]);
    expect(out).toContain('<h1 class="title">Fish &amp; &lt;chips&gt;</h1>');
    // Everything else is byte-identical.
    expect(out.replace(/<h1 class="title">.*?<\/h1>/u, "")).toBe(
      DOC.replace(/<h1 class="title">.*?<\/h1>/u, ""),
    );
  });

  test("refuses elements that contain other elements", () => {
    const error = refusal([{ op: "text", selector: "#top > p", tag: "p", text: "x" }]);
    expect(error.code).toBe(DIRECT_EDIT_ERROR);
    expect(error.message).toContain("contains other elements");
  });

  test("refuses a stale pick whose text changed since", () => {
    const error = refusal([
      {
        op: "text",
        selector: "body > main > section:nth-of-type(1) > p",
        tag: "p",
        from: "Old text",
        text: "x",
      },
    ]);
    expect(error.code).toBe(DIRECT_EDIT_STALE);
  });

  test("refuses a tag mismatch and script/style/void elements", () => {
    expect(refusal([{ op: "text", selector: "#top > h1", tag: "h2", text: "x" }]).code).toBe(
      DIRECT_EDIT_STALE,
    );
    expect(refusal([{ op: "text", selector: "head > style", tag: "style", text: "x" }]).code).toBe(
      DIRECT_EDIT_ERROR,
    );
    expect(
      refusal([
        {
          op: "text",
          selector: "body > main > section:nth-of-type(2) > img",
          tag: "img",
          text: "x",
        },
      ]).code,
    ).toBe(DIRECT_EDIT_ERROR);
  });

  test("refuses control characters", () => {
    expect(refusal([{ op: "text", selector: "#link", tag: "a", text: "a\u0000b" }]).code).toBe(
      DIRECT_EDIT_ERROR,
    );
  });

  test("keeps the replacement correct for list items that close implicitly", () => {
    const out = run([
      {
        op: "text",
        selector: "body > main > ul > li:nth-of-type(2)",
        tag: "li",
        from: "b",
        text: "B!",
      },
    ]);
    expect(out).toContain("<ul><li>a<li>B!<li>c</ul>");
  });
});

describe("style edits", () => {
  test("adds a style attribute to an element that has none", () => {
    const out = run([
      {
        op: "style",
        selector: "#top > h1",
        tag: "h1",
        set: { color: "#ff0000", "font-size": "40px" },
      },
    ]);
    expect(out).toContain('<h1 class="title" style="color: #ff0000; font-size: 40px">');
  });

  test("merges into an existing style and drops longhands overridden by a shorthand", () => {
    const out = run([
      {
        op: "style",
        selector: "body > main > section:nth-of-type(2) > p",
        tag: "p",
        set: { margin: "0 8px", color: "rgb(1, 2, 3)" },
      },
    ]);
    expect(out).toContain('<p style="margin: 0 8px; color: rgb(1, 2, 3)">Second</p>');
    expect(out).not.toContain("margin-left");
  });

  test("removing every declaration removes the attribute", () => {
    const out = run([
      {
        op: "style",
        selector: "body > main > section:nth-of-type(2) > p",
        tag: "p",
        remove: ["color", "margin-left"],
      },
    ]);
    expect(out).toContain("<p>Second</p>");
  });

  test("inserts before the slash of a self-closing tag", () => {
    const out = run(
      [{ op: "style", selector: "body > i", tag: "i", set: { opacity: "0.5" } }],
      "<body><i /></body>",
    );
    expect(out).toBe('<body><i style="opacity: 0.5" /></body>');
  });

  test("rejects properties and values outside the allowed set", () => {
    const base = { op: "style", selector: "#top > h1", tag: "h1" } as const;
    const bad: Array<Record<string, string>> = [
      { position: "fixed" },
      { color: "red; background: url(x)" },
      { color: "url(http://x/y)" },
      { "font-size": "calc(1px + 2px)" },
      { opacity: "2" },
      { "font-weight": "heavy" },
      { "background-color": "}</style><script>" },
      { margin: "1px 2px 3px 4px 5px" },
      { padding: "auto" },
      { color: "x".repeat(300) },
    ];
    for (const set of bad) {
      expect(refusal([{ ...base, set }]).code).toBe(DIRECT_EDIT_ERROR);
    }
    expect(refusal([{ ...base }]).message).toContain("at least one property");
    expect(refusal([{ ...base, remove: ["position"] }]).code).toBe(DIRECT_EDIT_ERROR);
  });

  test("validators accept the values the panel produces", () => {
    expect(styleValueProblem("color", "#2563eb")).toBeNull();
    expect(styleValueProblem("color", "var(--brand)")).toBeNull();
    expect(styleValueProblem("padding", "12px 16px")).toBeNull();
    expect(styleValueProblem("margin", "0 auto")).toBeNull();
    expect(styleValueProblem("line-height", "1.6")).toBeNull();
    expect(styleValueProblem("opacity", "0.5")).toBeNull();
    expect(styleValueProblem("text-align", "center")).toBeNull();
  });

  test("inline style parsing respects parentheses and quotes", () => {
    expect(parseInlineStyle("background: url(a;b); font-family: 'A;B', serif")).toEqual([
      ["background", "url(a;b)"],
      ["font-family", "'A;B', serif"],
    ]);
    expect(mergeInlineStyle("color: red", { color: "blue" })).toBe("color: blue");
  });
});

describe("attribute edits", () => {
  test("sets, replaces and removes allowed attributes", () => {
    const base = {
      op: "attribute",
      selector: "body > main > section:nth-of-type(2) > img",
      tag: "img",
    } as const;
    expect(run([{ ...base, name: "alt", value: 'A "quoted" & new' }])).toContain(
      'alt="A &quot;quoted&quot; &amp; new"',
    );
    expect(run([{ ...base, name: "title", value: "Tip" }])).toContain(
      '<img src="a.png" alt="old" title="Tip">',
    );
    expect(run([{ ...base, name: "alt", value: null }])).toContain('<img src="a.png">');
  });

  test("refuses unsafe links and other attributes", () => {
    const link = { op: "attribute", selector: "#link", tag: "a", name: "href" } as const;
    expect(refusal([{ ...link, value: "javascript:alert(1)" }]).code).toBe(DIRECT_EDIT_ERROR);
    expect(refusal([{ ...link, value: "data:text/html,x" }]).code).toBe(DIRECT_EDIT_ERROR);
    expect(run([{ ...link, value: "https://example.com/a?b=1&c=2" }])).toContain(
      'href="https://example.com/a?b=1&amp;c=2"',
    );
    expect(refusal([{ ...link, name: "onclick", value: "x()" }]).code).toBe(DIRECT_EDIT_ERROR);
    expect(refusal([{ ...link, name: "style", value: "x" }]).code).toBe(DIRECT_EDIT_ERROR);
    expect(refusal([{ ...link, value: "a\nb" }]).code).toBe(DIRECT_EDIT_ERROR);
  });
});

describe("remove", () => {
  test("removes one element and nothing else", () => {
    const out = run([
      { op: "remove", selector: "body > main > section:nth-of-type(1)", tag: "section" },
    ]);
    expect(out).not.toContain("<h2>One</h2>");
    expect(out).toContain("<h2>Two</h2>");
  });

  test("refuses html, head and body", () => {
    expect(refusal([{ op: "remove", selector: "body", tag: "body" }]).code).toBe(DIRECT_EDIT_ERROR);
    expect(refusal([{ op: "remove", selector: "head", tag: "head" }]).code).toBe(DIRECT_EDIT_ERROR);
  });
});

describe("batches", () => {
  test("apply in order, each against the previous result", () => {
    const out = run([
      { op: "remove", selector: "body > main > section:nth-of-type(1)", tag: "section" },
      // After the removal the second section is now the first.
      {
        op: "text",
        selector: "body > main > section > h2",
        tag: "h2",
        from: "Two",
        text: "Now first",
      },
    ]);
    expect(out).toContain("<h2>Now first</h2>");
  });

  test("a failing edit applies none of the batch", () => {
    const error = refusal([
      { op: "text", selector: "#top > h1", tag: "h1", text: "Changed" },
      { op: "text", selector: "#nope", tag: "p", text: "x" },
    ]);
    expect(error.code).toBe(DIRECT_EDIT_NOT_FOUND);
    expect(error.index).toBe(1);
    expect(error.message).toContain("(edit 2)");
  });

  test("rejects empty and oversized batches and malformed ops", () => {
    expect(refusal([]).code).toBe(DIRECT_EDIT_ERROR);
    const many = Array.from(
      { length: 21 },
      () => ({ op: "remove", selector: "#link", tag: "a" }) as const,
    );
    expect(refusal(many as DirectEdit[]).message).toContain("At most 20");
    expect(
      refusal([{ op: "text", selector: "#top > h1", tag: "h1" } as unknown as DirectEdit]).code,
    ).toBe(DIRECT_EDIT_ERROR);
    expect(
      refusal([{ op: "explode", selector: "#a", tag: "a" } as unknown as DirectEdit]).code,
    ).toBe(DIRECT_EDIT_ERROR);
  });

  test("works on a fragment without html or body tags", () => {
    const out = run(
      [{ op: "text", selector: "body > h1", tag: "h1", from: "Hi", text: "Hello" }],
      "<h1>Hi</h1><p>there</p>",
    );
    expect(out).toBe("<h1>Hello</h1><p>there</p>");
  });
});
