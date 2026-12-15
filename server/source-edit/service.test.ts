import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createDesignService, type DesignService } from "../design-service";
import { createDesignFileStore } from "../files/store";
import type { SourceEditCore } from "./core";
import { createSourceEditService, type SourceEditService } from "./service";

const generated = fileURLToPath(new URL("../codesign/generated/core.cjs", import.meta.url));
// The planner is built from the pinned source (tools/codesign-ui/build.mjs) and never committed.
const built = existsSync(generated);
const core = built
  ? (createRequire(import.meta.url)(generated) as { sourceEdit: SourceEditCore }).sourceEdit
  : (null as unknown as SourceEditCore);

const scope = { projectId: "project-1", workspaceId: "workspace-1" };
const context = {
  paseo: {
    workspaces: {
      ref: (id: string) => ({
        refresh: async () => ({ id, projectId: scope.projectId, archivingAt: null }),
      }),
    },
  },
} as unknown as PluginHandlerContext;
const html = "<!doctype html>\n<html><body><h1>First</h1></body></html>";

let dataDirectory: string;
let service: DesignService;
let edits: SourceEditService;
let designId: string;

beforeEach(async () => {
  dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-design-edit-"));
  service = createDesignService({ dataDirectory });
  const created = await service.create(scope, context, {
    title: "Launch page",
    kind: "page",
    html,
    expectedRevision: 1,
  });
  designId = created.document!.artifact.id;
  edits = createSourceEditService({
    service,
    files: createDesignFileStore({ dataDirectory, service }),
    core,
  });
});

afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
});

const stored = async () => (await service.read(scope, context, designId)).html;

test("an unbuilt checkout refuses with a diagnostic code", async () => {
  const unbuilt = createSourceEditService({
    service,
    files: createDesignFileStore({ dataDirectory, service }),
    core: null,
  });
  const result = await unbuilt.run(scope, context, "inspect", {});
  expect(result).toMatchObject({ status: "rejected", reason: "unavailable" });
  expect(result.message).toContain("LYRE_DESIGN_BUILD_MISSING");
});

describe.skipIf(!built)("source edits", () => {
  async function inspect() {
    const result = await edits.run(scope, context, "inspect", {
      schemaVersion: 1,
      designId,
      path: "index.html",
      expectedContent: await stored(),
    });
    expect(result.status).toBe("ready");
    return result as unknown as {
      sourceHash: string;
      canUndo: boolean;
      targets: { id: string; editableFields: { kind: string }[] }[];
    };
  }

  const request = (sourceHash: string) => ({
    schemaVersion: 1,
    designId,
    path: "index.html",
    expectedSourceHash: sourceHash,
    previewRevision: "preview-1",
  });

  async function setText(value: string) {
    const seen = await inspect();
    const target = seen.targets.find((item) =>
      item.editableFields.some((field) => field.kind === "set-text"),
    )!;
    const field = target.editableFields.find((item) => item.kind === "set-text")!;
    return edits.run(scope, context, "apply", {
      ...request(seen.sourceHash),
      targetId: target.id,
      scope: "source-definition",
      operation: { ...field, value },
    });
  }

  test("applies a text edit as a revision, then undoes and redoes it", async () => {
    const applied = await setText("Second");
    expect(applied).toMatchObject({ status: "applied", canUndo: true, canRedo: false });
    expect(await stored()).toContain("<h1>Second</h1>");

    const undone = await edits.run(scope, context, "undo", request(applied.sourceHash as string));
    expect(undone).toMatchObject({ status: "applied", canUndo: false, canRedo: true });
    expect(await stored()).toBe(html);

    const redone = await edits.run(scope, context, "redo", request(undone.sourceHash as string));
    expect(redone.status).toBe("applied");
    expect(await stored()).toContain("<h1>Second</h1>");
  });

  test("refuses to edit or undo over a change made elsewhere", async () => {
    const applied = await setText("Second");
    const { revision } = await service.snapshot(scope, context);
    await service.update(scope, context, {
      artifactId: designId,
      html: html.replace("First", "Agent"),
      expectedRevision: revision,
    });
    const undone = await edits.run(scope, context, "undo", request(applied.sourceHash as string));
    expect(undone).toMatchObject({ status: "rejected", reason: "stale-source" });
    expect(await stored()).toContain("Agent");
    expect((await inspect()).canUndo).toBe(false);
  });

  test("refuses other file types and paths outside the design", async () => {
    for (const [file, reason] of [
      ["notes.md", "unsupported-source"],
      ["../index.html", "unsafe-path"],
    ]) {
      const result = await edits.run(scope, context, "inspect", {
        schemaVersion: 1,
        designId,
        path: file,
        expectedContent: "",
      });
      expect(result).toMatchObject({ status: "rejected", reason });
    }
  });
});
