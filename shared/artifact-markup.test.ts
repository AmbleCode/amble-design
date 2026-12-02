import { describe, expect, test } from "vitest";
import { createArtifactParser, parseArtifactMarkup } from "./artifact-markup";

function collect(deltas: readonly string[]) {
  const parser = createArtifactParser();
  const events = [];
  for (const delta of deltas) {
    for (const event of parser.feed(delta)) events.push(event);
  }
  for (const event of parser.flush()) events.push(event);
  return events;
}

describe("artifact parser (ported from Open CoDesign)", () => {
  test("passes plain text through unchanged", () => {
    const events = collect(["Just a sentence."]);
    expect(events).toEqual([{ type: "text", delta: "Just a sentence." }]);
  });

  test("parses one complete artifact and its attributes", () => {
    const parsed = parseArtifactMarkup(
      'Intro\n<artifact identifier="hero" type="text/html" title="Hero">\n<h1>Hi</h1>\n</artifact>Outro',
    );
    expect(parsed.artifacts).toEqual([
      {
        identifier: "hero",
        type: "text/html",
        title: "Hero",
        content: "\n<h1>Hi</h1>\n",
      },
    ]);
    expect(parsed.text).toBe("Intro\nOutro");
  });

  test("a quoted > inside an attribute does not end the open tag", () => {
    const parsed = parseArtifactMarkup(
      '<artifact identifier="a" type="text/html" title="a > b"><p>x</p></artifact>',
    );
    expect(parsed.artifacts[0]?.title).toBe("a > b");
    expect(parsed.artifacts[0]?.content).toBe("<p>x</p>");
  });

  test("streams content in chunks and ends once", () => {
    const events = collect([
      "<art",
      'ifact identifier="x" type="text/html" title="X">',
      "<p>one</p>",
      "</artif",
      "act>",
    ]);
    expect(events.filter((event) => event.type === "artifact:start")).toHaveLength(1);
    expect(events.filter((event) => event.type === "artifact:end")).toHaveLength(1);
    const end = events.find((event) => event.type === "artifact:end");
    expect(end?.type === "artifact:end" ? end.fullContent : "").toBe("<p>one</p>");
    expect(events.filter((event) => event.type === "text")).toEqual([]);
  });

  test("a truncated artifact is finalized at flush", () => {
    const parsed = parseArtifactMarkup('<artifact identifier="x" type="text/html" title="X">open');
    expect(parsed.artifacts).toHaveLength(1);
    expect(parsed.artifacts[0]?.content).toBe("open");
  });

  test("a lookalike token is preserved as text", () => {
    const parsed = parseArtifactMarkup("Use <artifactual> text and <artifact> alone.");
    expect(parsed.artifacts).toEqual([]);
    expect(parsed.text).toContain("<artifactual>");
  });
});
