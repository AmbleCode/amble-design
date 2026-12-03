import { describe, expect, test } from "vitest";
import { designTemplate } from "./templates";
import {
  DeckNotesError,
  deckSlideDocument,
  markupToText,
  parseDeck,
  setSlideNotes,
  setTagAttribute,
} from "./deck";

const doc = (body: string, head = "") =>
  `<!doctype html><html><head><title>Deck</title><style>.slide{display:none}.slide.active{display:block}</style>${head}</head><body>${body}</body></html>`;

describe("slide detection", () => {
  test("finds the slides of the starter deck", () => {
    const info = parseDeck(designTemplate("deck").html);
    expect(info.source).toBe("class");
    expect(info.slides.length).toBeGreaterThanOrEqual(4);
    expect(info.slides[0]!.title.length).toBeGreaterThan(0);
    expect(info.canvas).toEqual({ width: 1280, height: 720 });
  });

  test("prefers slide classes, then sections, then screen labels", () => {
    expect(
      parseDeck(doc('<div class="deck-slide">a</div><div class="deck-slide">b</div>')).source,
    ).toBe("class");
    const sections = parseDeck(
      doc("<main><section><h2>One</h2></section><section><h2>Two</h2></section></main>"),
    );
    expect(sections.source).toBe("section");
    expect(sections.slides.map((slide) => slide.title)).toEqual(["One", "Two"]);
    const labels = parseDeck(
      doc('<div data-screen-label="01 Cover">x</div><div data-screen-label="02 Agenda">y</div>'),
    );
    expect(labels.source).toBe("screen-label");
    expect(labels.slides[1]!.title).toBe("02 Agenda");
  });

  test("keeps only the outermost slide element", () => {
    const info = parseDeck(
      doc(
        '<section class="slide"><div class="slide-frame">inner</div></section><section class="slide">b</section>',
      ),
    );
    expect(info.slides).toHaveLength(2);
  });

  test("a document without slides is not a deck", () => {
    const info = parseDeck(doc("<div><p>Hello</p></div>"));
    expect(info.slides).toEqual([]);
    expect(info.source).toBeNull();
  });

  test("ignores slide markup inside comments, scripts and styles", () => {
    const info = parseDeck(
      doc(
        '<!-- <section>nope</section> --><script>var x = "<section>no</section>";</script><section>real</section>',
        "<style>/* <section> */</style>",
      ),
    );
    expect(info.slides).toHaveLength(1);
  });

  test("tolerates unclosed tags and attributes with angle brackets", () => {
    const info = parseDeck(doc('<section title="a > b"><p>one<section><p>two'));
    expect(info.slides.length).toBeGreaterThan(0);
    expect(() => parseDeck("<section")).not.toThrow();
    expect(() => parseDeck("")).not.toThrow();
  });

  test("reads the canvas from a deck-stage element and caps the slide count", () => {
    const stage = parseDeck(
      doc('<deck-stage width="1920" height="1080"><section class="slide">a</section></deck-stage>'),
    );
    expect(stage.canvas).toEqual({ width: 1920, height: 1080 });
    const many = parseDeck(doc("<section>x</section>".repeat(250)));
    expect(many.slides).toHaveLength(200);
    expect(many.truncated).toBe(true);
  });
});

describe("speaker notes", () => {
  test("reads data-notes, aside.notes and the speaker-notes JSON block", () => {
    const html = doc(
      [
        '<section class="slide" data-notes="Say hello &amp; smile"><h1>A</h1></section>',
        '<section class="slide"><h1>B</h1><aside class="notes"><p>First line</p><p>Second &lt;line&gt;</p></aside></section>',
        '<section class="slide"><h1>C</h1></section>',
        '<script type="application/json" id="speaker-notes">["ignored","ignored","From JSON"]</script>',
      ].join(""),
    );
    const slides = parseDeck(html).slides;
    expect(slides[0]).toMatchObject({ notes: "Say hello & smile", notesSource: "attribute" });
    expect(slides[1]).toMatchObject({ notes: "First line\nSecond <line>", notesSource: "aside" });
    expect(slides[2]).toMatchObject({ notes: "From JSON", notesSource: "json" });
  });

  test("a deck with no notes reports empty strings", () => {
    const slides = parseDeck(designTemplate("deck").html).slides;
    expect(slides.every((slide) => slide.notes === "" && slide.notesSource === null)).toBe(true);
  });

  test("a broken JSON block yields no notes and no error", () => {
    const html = doc('<section>a</section><script id="speaker-notes">[1,</script>');
    expect(parseDeck(html).slides[0]!.notes).toBe("");
  });

  test("markupToText keeps line breaks and decodes entities", () => {
    expect(markupToText("a<br>b &amp; c<p>d</p><p>e</p>")).toBe("a\nb & cd\ne");
  });
});

describe("rendering one slide", () => {
  const html = doc(
    '<section class="slide first"><h1>One</h1></section><section class="slide"><h1>Two</h1><aside class="notes">secret</aside></section>',
  );
  const info = parseDeck(html);

  test("hide mode keeps every slide, hides the others and marks the active one", () => {
    const output = deckSlideDocument(html, info, 1, "hide");
    expect(output).toContain('data-amble-slide="0"');
    expect(output).toContain('data-amble-slide="1"');
    expect(output).toContain(
      '[data-amble-slide]:not([data-amble-slide="1"]){display:none!important}',
    );
    expect(output).toMatch(
      /data-amble-slide="1"[^>]*class="slide active is-active current present"|class="slide active is-active current present"[^>]*data-amble-slide="1"/u,
    );
    expect(output).toContain("<h1>One</h1>");
    expect(output).toContain("aside.notes");
  });

  test("isolate mode carries only the chosen slide", () => {
    const output = deckSlideDocument(html, info, 0, "isolate");
    expect(output).toContain("<h1>One</h1>");
    expect(output).not.toContain("<h1>Two</h1>");
    expect(output).toContain("<style>.slide{display:none}");
  });

  test("an unknown slide leaves the document unchanged", () => {
    expect(deckSlideDocument(html, info, 9, "hide")).toBe(html);
  });

  test("setTagAttribute adds, replaces and removes", () => {
    expect(setTagAttribute('<section class="a">', "data-x", 'q"1')).toBe(
      '<section data-x="q&quot;1" class="a">',
    );
    expect(setTagAttribute('<section data-x="old">', "data-x", "new")).toBe(
      '<section data-x="new">',
    );
    expect(setTagAttribute('<section data-x="old" id="s">', "data-x", null)).toBe(
      '<section id="s">',
    );
  });
});

describe("setSlideNotes", () => {
  test("adds a data-notes attribute to a slide with none and reads it back", () => {
    const html = designTemplate("deck").html;
    const output = setSlideNotes(html, 1, 'Mention "growth" & churn\nthen pause');
    expect(parseDeck(output).slides[1]!.notes).toBe('Mention "growth" & churn\nthen pause');
    expect(parseDeck(output).slides[0]!.notes).toBe("");
    expect(output.length).toBeGreaterThan(html.length);
  });

  test("edits an existing aside in place and escapes markup", () => {
    const html = doc('<section><h1>A</h1><aside class="notes">old</aside></section>');
    const output = setSlideNotes(html, 0, "new <b>bold</b>");
    expect(output).toContain("new &lt;b&gt;bold&lt;/b&gt;");
    expect(parseDeck(output).slides[0]!.notes).toBe("new <b>bold</b>");
  });

  test("updates the JSON block without breaking out of the script", () => {
    const html = doc(
      '<section>a</section><section>b</section><script type="application/json" id="speaker-notes">["one"]</script>',
    );
    const output = setSlideNotes(html, 1, "</script><script>alert(1)</script>");
    expect(parseDeck(output).slides[1]!.notes).toBe("</script><script>alert(1)</script>");
    expect(output.match(/<script/giu)).toHaveLength(1);
    expect(parseDeck(output).slides[0]!.notes).toBe("one");
  });

  test("clearing removes the note from every source", () => {
    const html = doc(
      '<section data-notes="x"><aside class="notes">y</aside></section><script type="application/json" id="speaker-notes">["z"]</script>',
    );
    expect(parseDeck(setSlideNotes(html, 0, "")).slides[0]!.notes).toBe("");
  });

  test("refuses a missing slide and oversized notes with diagnostic codes", () => {
    const html = designTemplate("deck").html;
    expect(() => setSlideNotes(html, 99, "x")).toThrowError(/LYRE_DESIGN_SLIDE_NOT_FOUND/u);
    expect(() => setSlideNotes(html, 0, "x".repeat(9000))).toThrowError(DeckNotesError);
  });

  test("the rest of the document is untouched", () => {
    const html = designTemplate("deck").html;
    const output = setSlideNotes(html, 0, "hi");
    expect(output.replace(' data-notes="hi"', "")).toBe(html);
  });
});
