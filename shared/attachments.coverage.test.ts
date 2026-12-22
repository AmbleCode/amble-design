import { describe, expect, test } from "vitest";
import {
  DESIGN_ATTACHMENT_INLINE_BYTES,
  DESIGN_ATTACHMENT_MAX_ITEMS,
  designArtifactUrl,
  designAttachmentText,
  designAttachments,
  searchDesignAttachments,
} from "./attachments";
import type { DesignArtifact } from "./design";
import { DESIGN_BRIEF } from "./guide";

const artifact = {
  id: "page-1",
  title: "Landing",
  kind: "deck",
  revision: 4,
  bytes: 1234,
} as unknown as DesignArtifact;

describe("constants", () => {
  test("inline limit is 64 KiB and the picker holds 30 items", () => {
    expect(DESIGN_ATTACHMENT_INLINE_BYTES).toBe(65_536);
    expect(DESIGN_ATTACHMENT_MAX_ITEMS).toBe(30);
  });
});

describe("search_design_attachments input", () => {
  const ok = (v: unknown) => searchDesignAttachments.input.safeParse(v).success;

  test("accepts a query and workspace, including an empty query", () => {
    expect(ok({ query: "hero", workspaceId: "w" })).toBe(true);
    expect(ok({ query: "", workspaceId: "w" })).toBe(true);
  });

  test("enforces the 200-character limits and a non-empty workspace", () => {
    expect(ok({ query: "a".repeat(200), workspaceId: "w" })).toBe(true);
    expect(ok({ query: "a".repeat(201), workspaceId: "w" })).toBe(false);
    expect(ok({ query: "a", workspaceId: "" })).toBe(false);
    expect(ok({ query: "a", workspaceId: "w".repeat(201) })).toBe(false);
  });

  test("is strict and requires both fields", () => {
    expect(ok({ query: "a", workspaceId: "w", extra: 1 })).toBe(false);
    expect(ok({ workspaceId: "w" })).toBe(false);
    expect(ok({ query: "a" })).toBe(false);
  });
});

describe("designAttachments source", () => {
  test("describes the picker", () => {
    expect(designAttachments.id).toBe("designs");
    expect(designAttachments.title).toBe("Design");
    expect(designAttachments.search).toBe(searchDesignAttachments);
  });
});

describe("designArtifactUrl", () => {
  test("builds an amble-design URL with the revision", () => {
    expect(designArtifactUrl({ projectId: "p", workspaceId: "w" }, artifact)).toBe(
      "amble-design://artifact/p/w/page-1?revision=4",
    );
  });

  test("percent-encodes scope parts so they cannot add path segments or a query", () => {
    const url = designArtifactUrl({ projectId: "a/b", workspaceId: "c?d#e f" }, artifact);
    expect(url).toBe("amble-design://artifact/a%2Fb/c%3Fd%23e%20f/page-1?revision=4");
    expect(new URL(url).searchParams.get("revision")).toBe("4");
  });
});

describe("designAttachmentText", () => {
  const url = "amble-design://artifact/p/w/page-1?revision=4";

  test("inlines the HTML in a fenced block", () => {
    const text = designAttachmentText({ url, artifact, html: "<p>x</p>" });
    const lines = text.split("\n");
    expect(lines[0]).toBe(DESIGN_BRIEF);
    expect(lines).toContain("Design: Landing");
    expect(lines).toContain("Kind: Deck");
    expect(lines).toContain("Artifact id: page-1 (revision 4)");
    expect(lines).toContain(`Reference: ${url}`);
    expect(text).toContain("Current HTML (read it again with read_design_artifact");
    expect(text.endsWith("```html\n<p>x</p>\n```")).toBe(true);
  });

  test("a null html is attached by reference with the byte size and no code fence", () => {
    const text = designAttachmentText({ url, artifact, html: null });
    expect(text).toContain("The HTML (1234 bytes) is not inlined. Read it with read_design_artifact");
    expect(text).not.toContain("```");
  });

  test("an empty string is still inlined", () => {
    const text = designAttachmentText({ url, artifact, html: "" });
    expect(text).toContain("```html\n\n```");
  });
});
