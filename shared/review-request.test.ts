import { describe, expect, test } from "vitest";
import { commentsRequest, designRequest } from "./review-request";

describe("commentsRequest", () => {
  test("writes out every comment with where it points", () => {
    const request = commentsRequest([
      { id: "c1", text: "Bigger\n  title", tag: "h1", selector: "main > h1" },
      { id: "c2", text: "Softer", tag: "div", selector: ".card", sourcePath: "about.html" },
    ]);
    expect(request).toContain("these 2 comments");
    expect(request).toContain("1. Bigger title\n   On <h1> main > h1 (comment id c1)");
    expect(request).toContain("2. Softer\n   On <div> .card in about.html (comment id c2)");
    expect(request).toContain("resolve_design_comment");
  });

  test("speaks of one comment as one", () => {
    expect(commentsRequest([{ id: "c", text: "x", tag: "p", selector: "p" }])).toContain(
      "for this comment:",
    );
  });
});

test("designRequest names the scope and the design to read", () => {
  const scope = { projectId: "p", workspaceId: "w" };
  expect(designRequest(scope, "d1", "Change it")).toContain("Read artifactId d1");
  expect(designRequest(scope, null, "")).toContain("to create a design");
});
