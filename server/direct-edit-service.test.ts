import type { PluginHandlerContext } from "@amble/plugin/server";
import { describe, expect, test, vi } from "vitest";
import { patchElements } from "./direct-edit-service";

const scope = { projectId: "p", workspaceId: "w" };
const host = {} as PluginHandlerContext;
const HTML = `<!doctype html><html><body><h1>Launch</h1><p>Body</p></body></html>`;

function fakeService(html = HTML) {
  return {
    read: vi.fn(async () => ({ artifact: { id: "launch" }, html })),
    update: vi.fn(async (_scope: unknown, _context: unknown, _input: { html: string; artifactId: string }) => ({
      saved: true,
    })),
  };
}

describe("patchElements", () => {
  test("applies the edits to the stored source and saves one update at the expected revision", async () => {
    const service = fakeService();
    const result = await patchElements(service as never, scope, host, {
      artifactId: "launch",
      expectedRevision: 4,
      edits: [{ op: "text", selector: "body > h1", tag: "h1", text: "Launch day" }],
    });
    expect(result).toEqual({ saved: true });
    expect(service.read).toHaveBeenCalledWith(scope, host, "launch");
    expect(service.update).toHaveBeenCalledTimes(1);
    const saved = service.update.mock.calls[0]![2];
    expect(saved).toMatchObject({ artifactId: "launch", expectedRevision: 4 });
    expect(saved.html).toContain("Launch day");
    expect(saved.html).toContain("<p>Body</p>");
  });

  test("a refused edit saves nothing", async () => {
    const service = fakeService();
    await expect(
      patchElements(service as never, scope, host, {
        artifactId: "launch",
        expectedRevision: 1,
        edits: [{ op: "text", selector: "body > h9", tag: "h9", text: "x" }],
      }),
    ).rejects.toThrow(/LYRE_DESIGN_EDIT_NOT_FOUND/u);
    expect(service.update).not.toHaveBeenCalled();
  });

  test("a failed read stops before any edit is applied", async () => {
    const service = {
      read: vi.fn(async () => {
        throw new Error("LYRE_DESIGN_ARTIFACT_NOT_FOUND: gone");
      }),
      update: vi.fn(),
    };
    await expect(
      patchElements(service as never, scope, host, {
        artifactId: "x",
        expectedRevision: 1,
        edits: [{ op: "remove", selector: "body > h1", tag: "h1" }],
      }),
    ).rejects.toThrow("ARTIFACT_NOT_FOUND");
    expect(service.update).not.toHaveBeenCalled();
  });

  test("an edit that changes nothing structural still goes through the normal update path", async () => {
    const service = fakeService();
    await patchElements(service as never, scope, host, {
      artifactId: "launch",
      expectedRevision: 2,
      edits: [{ op: "remove", selector: "body > p", tag: "p" }],
    });
    const saved = service.update.mock.calls[0]![2];
    expect(saved.html).not.toContain("<p>Body</p>");
    expect(saved.html).toContain("<h1>Launch</h1>");
  });
});
