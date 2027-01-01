import { describe, expect, test } from "vitest";
import {
  allElements,
  attribute,
  HTML_TREE_MAX_DEPTH,
  HTML_TREE_MAX_ELEMENTS,
  innerSource,
  RAW_TEXT_TAGS,
  scanHtml,
  VOID_TAGS,
} from "./html-tree";

const tags = (source: string) => allElements(scanHtml(source)).map((e) => e.tag);

describe("scanHtml structure", () => {
  test("an empty document has a synthetic root with no children", () => {
    const root = scanHtml("");
    expect(root.root).toBe(true);
    expect(root.tag).toBe("#root");
    expect(root.children).toEqual([]);
  });

  test("records exact offsets for an element", () => {
    const source = "<div id=a>hi</div>";
    const [div] = scanHtml(source).children;
    expect(div.tag).toBe("div");
    expect(div.start).toBe(0);
    expect(div.startTagEnd).toBe(10);
    expect(div.closeStart).toBe(12);
    expect(div.end).toBe(source.length);
    expect(innerSource(source, div)).toBe("hi");
  });

  test("nests children and links parents", () => {
    const root = scanHtml("<ul><li>a</li><li>b</li></ul>");
    const ul = root.children[0];
    expect(ul.children.map((c) => c.tag)).toEqual(["li", "li"]);
    expect(ul.children[0].parent).toBe(ul);
    expect(ul.parent).toBe(root);
  });

  test("tag names are lower-cased and mismatched end tags are ignored", () => {
    expect(tags("<DIV><SPAN></p></SPAN></DIV>")).toEqual(["div", "span"]);
  });

  test("an end tag closes intervening open elements without an end", () => {
    const source = "<div><b><i>x</div>y";
    const div = scanHtml(source).children[0];
    expect(div.end).toBe(source.indexOf("y"));
    const i = div.children[0].children[0];
    expect(i.closeStart).toBe(-1);
  });

  test("unclosed elements run to the end of the source", () => {
    const source = "<div><p>text";
    const div = scanHtml(source).children[0];
    expect(div.end).toBe(source.length);
    expect(div.closeStart).toBe(-1);
    expect(innerSource(source, div)).toBe("");
  });
});

describe("scanHtml special nodes", () => {
  test("void elements and self-closed tags have no children or close", () => {
    const source = "<p>a<br>b<img src=x><x-y/>c</p>";
    const p = scanHtml(source).children[0];
    expect(p.children.map((c) => c.tag)).toEqual(["br", "img", "x-y"]);
    for (const child of p.children) {
      expect(child.closeStart).toBe(-1);
      expect(child.end).toBe(child.startTagEnd);
    }
  });

  test("exports the void and raw text tag sets", () => {
    expect(VOID_TAGS.has("br")).toBe(true);
    expect(VOID_TAGS.has("div")).toBe(false);
    expect(RAW_TEXT_TAGS.has("script")).toBe(true);
    expect(RAW_TEXT_TAGS.has("p")).toBe(false);
  });

  test("comments, doctype and processing instructions create no elements", () => {
    expect(tags("<!doctype html><!-- <div> --><?xml x?><p>a</p>")).toEqual(["p"]);
  });

  test("an unterminated comment swallows the rest", () => {
    expect(tags("<p>a</p><!-- <div>")).toEqual(["p"]);
  });

  test("raw text elements hide markup inside", () => {
    const source = "<script>if (a<b) { x = '<div>' }</script><p>z</p>";
    const root = scanHtml(source);
    expect(root.children.map((c) => c.tag)).toEqual(["script", "p"]);
    expect(root.children[0].children).toEqual([]);
    expect(innerSource(source, root.children[0])).toBe("if (a<b) { x = '<div>' }");
  });

  test("raw text end tag match is case-insensitive and needs a boundary", () => {
    const source = "<style>a{}</styleX>b{}</STYLE ><p></p>";
    const root = scanHtml(source);
    expect(root.children.map((c) => c.tag)).toEqual(["style", "p"]);
    expect(innerSource(source, root.children[0])).toBe("a{}</styleX>b{}");
  });

  test("an unterminated raw text element runs to the end", () => {
    const source = "<script>var a = 1;";
    const script = scanHtml(source).children[0];
    expect(script.end).toBe(source.length);
    expect(script.closeStart).toBe(-1);
  });

  test("a lone < and a < before a non-letter are text", () => {
    expect(tags("a < b <3 <p>x</p>")).toEqual(["p"]);
  });

  test("an unterminated start tag stops the scan", () => {
    expect(tags("<p>ok</p><div class=")).toEqual(["p"]);
    expect(tags('<p>ok</p><div class="open')).toEqual(["p"]);
  });
});

describe("scanHtml implicit end tags", () => {
  test("li closes the previous li", () => {
    const ul = scanHtml("<ul><li>a<li>b</ul>").children[0];
    expect(ul.children.map((c) => c.tag)).toEqual(["li", "li"]);
  });

  test("a block start tag closes an open p", () => {
    expect(scanHtml("<p>a<div>b</div>").children.map((c) => c.tag)).toEqual(["p", "div"]);
  });

  test("an inline start tag does not close p", () => {
    expect(scanHtml("<p>a<span>b</span></p>").children.map((c) => c.tag)).toEqual(["p"]);
  });

  test("dt and dd close each other", () => {
    const dl = scanHtml("<dl><dt>a<dd>b<dt>c</dl>").children[0];
    expect(dl.children.map((c) => c.tag)).toEqual(["dt", "dd", "dt"]);
  });

  test("td closes the previous td, and explicit row ends keep rows siblings", () => {
    const table = scanHtml("<table><tr><td>1<td>2</tr><tr><td>3</tr></table>").children[0];
    expect(table.children.map((c) => c.tag)).toEqual(["tr", "tr"]);
    expect(table.children[0].children.map((c) => c.tag)).toEqual(["td", "td"]);
  });

  test("a new row without an explicit row end closes the open cell and its row", () => {
    const table = scanHtml("<table><tr><td>1<td>2<tr><td>3</table>").children[0];
    expect(table.children.map((c) => c.tag)).toEqual(["tr", "tr"]);
    expect(table.children[0].children.map((c) => c.tag)).toEqual(["td", "td"]);
    expect(table.children[1].children.map((c) => c.tag)).toEqual(["td"]);
  });

  test("a new body section closes the open cell, row and section", () => {
    const table = scanHtml("<table><thead><tr><th>h<tbody><tr><td>b</table>").children[0];
    expect(table.children.map((c) => c.tag)).toEqual(["thead", "tbody"]);
  });

  test("an implicit close never crosses a nested table or list", () => {
    const outer = scanHtml("<ul><li>a<ul><li>b<li>c</ul><li>d</ul>").children[0];
    expect(outer.children.map((c) => c.tag)).toEqual(["li", "li"]);
    expect(outer.children[0].children.map((c) => c.tag)).toEqual(["ul"]);
    expect(outer.children[0].children[0].children.map((c) => c.tag)).toEqual(["li", "li"]);
  });

  test("option closes the previous option", () => {
    const select = scanHtml("<select><option>a<option>b</select>").children[0];
    expect(select.children.map((c) => c.tag)).toEqual(["option", "option"]);
  });

  test("a nested list's li does not close the outer li", () => {
    const outer = scanHtml("<ul><li>a<ul><li>b</li></ul></li></ul>").children[0];
    expect(outer.children).toHaveLength(1);
    expect(outer.children[0].children[0].tag).toBe("ul");
  });
});

describe("scanHtml attributes", () => {
  test("quoted, single-quoted, bare and valueless attributes", () => {
    const source = `<a href="x y" data-k='v' id=main hidden>`;
    const [a] = scanHtml(source).children;
    expect(a.attrs.map((x) => [x.name, x.value])).toEqual([
      ["href", "x y"],
      ["data-k", "v"],
      ["id", "main"],
      ["hidden", null],
    ]);
  });

  test("ranges point at the source text", () => {
    const source = `<a href="x y" id=main hidden>`;
    const [a] = scanHtml(source).children;
    const href = attribute(a, "href")!;
    expect(source.slice(href.start, href.end)).toBe('href="x y"');
    expect(source.slice(href.valueStart, href.valueEnd)).toBe("x y");
    const id = attribute(a, "id")!;
    expect(source.slice(id.start, id.end)).toBe("id=main");
    expect(source.slice(id.valueStart, id.valueEnd)).toBe("main");
    const hidden = attribute(a, "hidden")!;
    expect(hidden.valueStart).toBe(hidden.valueEnd);
  });

  test("names are lower-cased, spaces around = are allowed, entities are not decoded", () => {
    const [a] = scanHtml(`<a HREF = "a&amp;b">`).children;
    expect(attribute(a, "href")?.value).toBe("a&amp;b");
  });

  test("a > inside a quoted value does not end the tag", () => {
    const source = `<a title="a>b">t</a>`;
    const [a] = scanHtml(source).children;
    expect(a.startTagEnd).toBe(source.indexOf("t</a>"));
    expect(attribute(a, "title")?.value).toBe("a>b");
  });

  test("attribute() returns undefined when absent", () => {
    const [a] = scanHtml("<a>").children;
    expect(attribute(a, "href")).toBeUndefined();
  });
});

describe("allElements and innerSource", () => {
  test("allElements walks in document order", () => {
    expect(tags("<a><b></b><c><d></d></c></a><e></e>")).toEqual(["a", "b", "c", "d", "e"]);
  });

  test("innerSource is empty for an element with no close tag", () => {
    const source = "<br>";
    expect(innerSource(source, scanHtml(source).children[0])).toBe("");
  });
});

describe("scanHtml limits", () => {
  test("stops after the element limit and never throws", () => {
    const source = "<i></i>".repeat(HTML_TREE_MAX_ELEMENTS + 50);
    const root = scanHtml(source);
    expect(root.children.length).toBeLessThanOrEqual(HTML_TREE_MAX_ELEMENTS);
    expect(root.children.length).toBeGreaterThan(0);
  });

  test("stops past the depth limit", () => {
    const source = "<div>".repeat(HTML_TREE_MAX_DEPTH + 50);
    const all = allElements(scanHtml(source));
    expect(all.length).toBeGreaterThan(0);
    expect(all.length).toBeLessThanOrEqual(HTML_TREE_MAX_DEPTH + 2);
  });
});
