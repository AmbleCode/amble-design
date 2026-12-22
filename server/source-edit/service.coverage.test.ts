import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createDesignService, type DesignService } from "../design-service";
import { createDesignFileStore, type DesignFileStore } from "../files/store";
import type { SourceEditCore } from "./core";
import { createSourceEditService, type SourceEditService } from "./service";

// A stand-in planner: replaces text with `input.to`. It does not need the generated upstream bundle,
// so the service's own rules (stale checks, history, limits, error mapping) run in every checkout.
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const schema = {
  safeParse: (value: unknown) =>
    value &&
    typeof value === "object" &&
    typeof (value as { designId?: unknown }).designId === "string" &&
    typeof (value as { path?: unknown }).path === "string"
      ? { success: true as const, data: value as never }
      : { success: false as const },
};
const planner = {
  analyzeSourceEdit: ({ source }: { source: string }) => ({ status: "ready", sourceHash: sha(source) }),
  planSourceEdit: (input: { path: string; source: string; to?: string; reject?: boolean }) =>
    input.reject
      ? { schemaVersion: 1, status: "rejected", reason: "no-target", message: "nope", path: input.path, content: "", sourceHash: "" }
      : {
          schemaVersion: 1,
          status: "applied",
          path: input.path,
          content: input.source.replace("First", input.to ?? "First"),
          sourceHash: sha(input.source.replace("First", input.to ?? "First")),
        },
  planSourceEditBatch: (input: { path: string; source: string; to?: string }) =>
    planner.planSourceEdit(input),
  minimalPatch: (before: string, after: string) => ({ before, after }),
  sha256Hex: sha,
  SourceEditInspectRequestV1: schema,
  SourceEditApplyRequestV1: schema,
  SourceEditApplyBatchRequestV1: schema,
  SourceEditHistoryRequestV1: schema,
} as unknown as SourceEditCore;

const scope = { projectId: "p", workspaceId: "w" };
const host = {
  paseo: {
    workspaces: {
      ref: (id: string) => ({ refresh: async () => ({ id, projectId: "p", archivingAt: null }) }),
    },
  },
} as unknown as PluginHandlerContext;
const HTML = "<!doctype html><html><body><h1>First</h1></body></html>";

let dataDirectory: string;
let service: DesignService;
let files: DesignFileStore;
let edits: SourceEditService;

beforeEach(async () => {
  dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-design-source-edit-"));
  service = createDesignService({ dataDirectory, now: () => 1_700_000_000_000 });
  files = createDesignFileStore({ dataDirectory, service });
  const snapshot = await service.snapshot(scope, host);
  await service.create(scope, host, {
    title: "Landing",
    kind: "page",
    html: HTML,
    expectedRevision: snapshot.revision,
  });
  edits = createSourceEditService({ service, files, core: planner });
});
afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
});

const base = { schemaVersion: 1, designId: "landing", path: "index.html", previewRevision: "r1" };
const stored = async () => (await service.read(scope, host, "landing")).html;
const run = (method: Parameters<SourceEditService["run"]>[2], request: object) =>
  edits.run(scope, host, method, request) as Promise<any>;
const apply = (to: string, hash = sha(HTML)) =>
  run("apply", { ...base, expectedSourceHash: hash, to });

describe("source edit service", () => {
  test("an invalid request is rejected as invalid input", async () => {
    expect(await run("inspect", {})).toMatchObject({ status: "rejected", reason: "invalid-input" });
    expect(await run("apply", { designId: 5 })).toMatchObject({ reason: "invalid-input" });
  });

  test("source-list selection was removed", async () => {
    expect(await run("inspect", { ...base, selectionMode: "source", expectedContent: HTML })).toMatchObject({
      reason: "source-mode-removed",
    });
  });

  test("inspect analyses the stored source and reports history flags", async () => {
    const result = await run("inspect", { ...base, expectedContent: HTML });
    expect(result).toMatchObject({ status: "ready", schemaVersion: 1, sourceHash: sha(HTML), canUndo: false, canRedo: false });
  });

  test("inspect refuses when the preview's copy is out of date", async () => {
    expect(await run("inspect", { ...base, expectedContent: "<p>old</p>" })).toMatchObject({
      status: "rejected",
      reason: "stale-source",
    });
  });

  test("only jsx, tsx and html files can be edited", async () => {
    const result = await run("inspect", { ...base, path: "notes.md", expectedContent: "" });
    expect(result).toMatchObject({ status: "rejected", reason: "unsupported-source" });
  });

  test("a bad file path is reported as an unsafe path, a missing file as a workspace error", async () => {
    expect(await run("inspect", { ...base, path: "../x.html", expectedContent: "" })).toMatchObject({
      reason: "unsafe-path",
    });
    expect(await run("inspect", { ...base, path: "nope.html", expectedContent: "" })).toMatchObject({
      reason: "workspace-error",
    });
  });

  test("an unknown design is a workspace error and a scope refusal is thrown", async () => {
    expect(await run("inspect", { ...base, designId: "ghost", expectedContent: "" })).toMatchObject({
      reason: "workspace-error",
    });
    const denied = createSourceEditService({
      service: {
        read: async () => {
          throw new Error("LYRE_DESIGN_SCOPE_DENIED: no");
        },
      } as never,
      files,
      core: planner,
    });
    await expect(
      denied.run(scope, host, "inspect", { ...base, expectedContent: "" }),
    ).rejects.toThrow("LYRE_DESIGN_SCOPE_DENIED");
  });

  test("a failure without a diagnostic code gives a generic message that hides details", async () => {
    const broken = createSourceEditService({
      service: {
        read: async () => {
          throw new Error("ENOENT secret/path");
        },
      } as never,
      files,
      core: planner,
    });
    const result = (await broken.run(scope, host, "inspect", { ...base, expectedContent: "" })) as any;
    expect(result).toMatchObject({ reason: "workspace-error" });
    expect(result.message).toContain("LYRE_DESIGN_SOURCE_EDIT_FAILED");
    expect(result.message).not.toContain("secret");
  });

  test("apply saves the edit as a design revision and records an undo step", async () => {
    const result = await apply("Second");
    expect(result).toMatchObject({ status: "applied", previewRevision: "r1", canUndo: true, canRedo: false });
    expect(await stored()).toContain("<h1>Second</h1>");
    expect((await service.snapshot(scope, host)).artifacts[0]!.revision).toBe(2);
  });

  test("a planner rejection leaves the design untouched and records nothing", async () => {
    const result = await run("apply", { ...base, expectedSourceHash: sha(HTML), reject: true });
    expect(result).toMatchObject({ status: "rejected", reason: "no-target" });
    expect(await stored()).toBe(HTML);
    expect(await run("inspect", { ...base, expectedContent: HTML })).toMatchObject({ canUndo: false });
  });

  test("an edit that changes nothing does not add a revision or a history entry", async () => {
    const result = await apply("First");
    expect(result).toMatchObject({ status: "applied", canUndo: false });
    expect((await service.snapshot(scope, host)).artifacts[0]!.revision).toBe(1);
  });

  test("undo and redo walk the history over the exact source an edit left", async () => {
    const applied = await apply("Second");
    const after = applied.sourceHash as string;
    const undone = await run("undo", { ...base, expectedSourceHash: after });
    expect(undone).toMatchObject({ status: "applied", content: HTML, canUndo: false, canRedo: true, sourceHash: sha(HTML) });
    expect(await stored()).toBe(HTML);
    const redone = await run("redo", { ...base, expectedSourceHash: sha(HTML) });
    expect(redone).toMatchObject({ status: "applied", canUndo: true, canRedo: false });
    expect(await stored()).toContain("Second");
  });

  test("undo with nothing recorded or with a stale hash is refused", async () => {
    expect(await run("undo", { ...base, expectedSourceHash: sha(HTML) })).toMatchObject({
      reason: "nothing-to-undo",
    });
    expect(await run("redo", { ...base, expectedSourceHash: sha(HTML) })).toMatchObject({
      reason: "nothing-to-redo",
    });
    await apply("Second");
    expect(await run("undo", { ...base, expectedSourceHash: "wrong" })).toMatchObject({
      reason: "stale-source",
    });
  });

  test("history is dropped when the file changed outside the editor", async () => {
    const applied = await apply("Second");
    const snapshot = await service.snapshot(scope, host);
    await service.update(scope, host, {
      artifactId: "landing",
      html: "<!doctype html><html><body><h1>Elsewhere</h1></body></html>",
      expectedRevision: snapshot.revision,
    });
    const inspected = await run("inspect", {
      ...base,
      expectedContent: await stored(),
    });
    expect(inspected).toMatchObject({ canUndo: false, canRedo: false });
    expect(await run("undo", { ...base, expectedSourceHash: applied.sourceHash })).toMatchObject({
      status: "rejected",
    });
  });

  test("a new edit after an undo clears redo", async () => {
    const applied = await apply("Second");
    await run("undo", { ...base, expectedSourceHash: applied.sourceHash });
    const next = await apply("Third");
    expect(next).toMatchObject({ canUndo: true, canRedo: false });
  });

  test("edits to a supporting file are written to the file, not to index.html", async () => {
    await files.write(scope, host, "landing", "App.jsx", "export default () => <h1>First</h1>;");
    const request = { ...base, path: "App.jsx" };
    const hash = sha("export default () => <h1>First</h1>;");
    const result = await run("apply", { ...request, expectedSourceHash: hash, to: "Second" });
    expect(result).toMatchObject({ status: "applied", path: "App.jsx" });
    expect((await files.read(scope, host, "landing", "App.jsx")).content).toContain("Second");
    expect(await stored()).toBe(HTML);
  });

  test("binary-looking and oversized sources are refused", async () => {
    await files.write(scope, host, "landing", "bad.html", "<p>\u0000</p>");
    expect(await run("inspect", { ...base, path: "bad.html", expectedContent: "" })).toMatchObject({
      reason: "unsupported-source",
      message: expect.stringContaining("Binary"),
    });
    await files.write(scope, host, "landing", "big.html", `<p>${"x".repeat(2 * 1024 * 1024)}</p>`);
    expect(await run("inspect", { ...base, path: "big.html", expectedContent: "" })).toMatchObject({
      reason: "unsupported-source",
      message: expect.stringContaining("2 MiB"),
    });
  }, 60_000);

  test("history is kept per design and file", async () => {
    await files.write(scope, host, "landing", "App.jsx", "<h1>First</h1>");
    await apply("Second");
    const other = await run("inspect", { ...base, path: "App.jsx", expectedContent: "<h1>First</h1>" });
    expect(other).toMatchObject({ canUndo: false });
  });

  test("concurrent applies are serialised, so the second plans against the first's result", async () => {
    const [first, second] = await Promise.all([apply("Second"), apply("Third")]);
    expect(first).toMatchObject({ status: "applied", canUndo: true });
    // The stand-in planner only replaces "First", which the first edit already removed.
    expect(second.content).toContain("<h1>Second</h1>");
    expect(await stored()).toContain("<h1>Second</h1>");
    expect((await service.snapshot(scope, host)).artifacts[0]!.revision).toBe(2);
  });
});
