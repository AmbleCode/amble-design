import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  addDesignComment,
  deleteDesignComment,
  getDesignGuide,
  listDesignComments,
  patchDesignTweaks,
  readDesignTweaks,
  resolveDesignComment,
  streamBOperationNames,
  streamBPanelOperationNames,
  updateDesignComment,
} from "../../shared/actions";
import { DESIGN_GUIDE } from "../../shared/guide";
import { createDesignService } from "../design-service";
import { registerStreamBActions } from "./stream-b";
import type { DesignActionContext } from "./context";

const scope = { projectId: "p", workspaceId: "w" };
const context = {
  paseo: {
    workspaces: {
      ref: (id: string) => ({ refresh: async () => ({ id, projectId: "p", archivingAt: null }) }),
    },
  },
} as unknown as PluginHandlerContext;

const target = {
  selector: "h1",
  tag: "h1",
  snippet: "Hi",
  point: { x: 0.1, y: 0.2 },
  rect: { left: 0, top: 0, width: 10, height: 10 },
};

describe("stream B contracts", () => {
  test("only list, add, resolve and read_design_tweaks are agent-visible", () => {
    const contracts = [
      addDesignComment,
      listDesignComments,
      updateDesignComment,
      resolveDesignComment,
      deleteDesignComment,
      readDesignTweaks,
      patchDesignTweaks,
    ];
    const advertised = contracts.filter((contract) => "agent" in contract && contract.agent);
    expect(advertised.map((contract) => contract.name).sort()).toEqual(
      [...streamBOperationNames].sort(),
    );
    expect([...streamBOperationNames].sort()).toEqual([
      "add_design_comment",
      "list_design_comments",
      "read_design_tweaks",
      "resolve_design_comment",
    ]);
    const panelOnly = contracts
      .filter((contract) => !("agent" in contract) || !contract.agent)
      .map((contract) => contract.name);
    expect(panelOnly.sort()).toEqual([...streamBPanelOperationNames].sort());
  });

  test("inputs are strict and bounded", () => {
    const base = { ...scope, artifactId: "page", expectedRevision: 1 };
    expect(addDesignComment.input.safeParse({ ...base, text: "hi", target }).success).toBe(true);
    expect(addDesignComment.input.safeParse({ ...base, text: "hi", target: null }).success).toBe(
      true,
    );
    expect(addDesignComment.input.safeParse({ ...base, text: "" }).success).toBe(false);
    expect(addDesignComment.input.safeParse({ ...base, text: "x".repeat(2001) }).success).toBe(
      false,
    );
    expect(addDesignComment.input.safeParse({ ...base, text: "hi", extra: 1 }).success).toBe(false);
    expect(
      addDesignComment.input.safeParse({
        ...base,
        text: "hi",
        target: { ...target, tag: "<script>" },
      }).success,
    ).toBe(false);
    expect(
      addDesignComment.input.safeParse({
        ...base,
        text: "hi",
        target: { ...target, point: { x: 2, y: 0 } },
      }).success,
    ).toBe(false);
    expect(
      addDesignComment.input.safeParse({ ...base, artifactId: "../x", text: "hi" }).success,
    ).toBe(false);
    expect(
      addDesignComment.input.safeParse({ ...base, expectedRevision: 0, text: "hi" }).success,
    ).toBe(false);
    expect(
      listDesignComments.input.safeParse({ ...scope, artifactId: "page", status: "open" }).success,
    ).toBe(true);
    expect(
      listDesignComments.input.safeParse({ ...scope, artifactId: "page", status: "bogus" }).success,
    ).toBe(false);
    expect(
      resolveDesignComment.input.safeParse({
        ...base,
        commentId: "c1",
        resolution: "x".repeat(501),
      }).success,
    ).toBe(false);
    expect(
      patchDesignTweaks.input.safeParse({ ...base, values: { a: 1, b: "x", c: true } }).success,
    ).toBe(true);
    expect(patchDesignTweaks.input.safeParse({ ...base, values: { a: { n: 1 } } }).success).toBe(
      false,
    );
    expect(patchDesignTweaks.input.safeParse({ ...base, values: { a: null } }).success).toBe(false);
  });

  test("comment and tweak mutations all take expectedRevision", () => {
    for (const contract of [
      addDesignComment,
      updateDesignComment,
      resolveDesignComment,
      deleteDesignComment,
      patchDesignTweaks,
    ]) {
      const shape = (contract.input as unknown as { shape: Record<string, unknown> }).shape;
      expect(Object.keys(shape)).toContain("expectedRevision");
    }
  });

  test("the guide teaches comments and tweak authoring", () => {
    expect(DESIGN_GUIDE).toContain("## Tweaks");
    expect(DESIGN_GUIDE).toContain("EDITMODE-BEGIN");
    expect(DESIGN_GUIDE).toContain("list_design_comments");
    expect(DESIGN_GUIDE.length).toBeLessThan(getDesignGuide.output.shape.guide.maxLength ?? 20_000);
  });
});

describe("stream B handlers", () => {
  let directory: string;
  let handlers: Map<string, (input: unknown, context: PluginHandlerContext) => Promise<unknown>>;

  function register(dataDirectory: string | undefined) {
    handlers = new Map();
    const service = createDesignService({ dataDirectory: directory });
    registerStreamBActions(
      {
        handle: ((contract: { name: string }, handler: never) =>
          handlers.set(contract.name, handler)) as never,
      },
      { service, dataDirectory } as unknown as DesignActionContext,
    );
    return service;
  }

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "amble-design-b-"));
  });
  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  test("registers every contract", () => {
    register(directory);
    expect([...handlers.keys()].sort()).toEqual(
      [
        addDesignComment,
        deleteDesignComment,
        listDesignComments,
        patchDesignTweaks,
        readDesignTweaks,
        resolveDesignComment,
        updateDesignComment,
      ]
        .map((contract) => contract.name)
        .sort(),
    );
  });

  test("comment handlers refuse without a data directory instead of guessing one", async () => {
    register(undefined);
    await expect(
      handlers.get("list_design_comments")!({ ...scope, artifactId: "page" }, context),
    ).rejects.toThrow("LYRE_DESIGN_STORAGE_UNAVAILABLE");
  });

  test("round trip through the handlers, validated by the output schemas", async () => {
    const service = register(directory);
    await service.create(scope, context, {
      title: "Page",
      kind: "page",
      html: '<h1>Hi</h1><script>x=/*EDITMODE-BEGIN*/{"size":3}/*EDITMODE-END*/;</script>',
      expectedRevision: 1,
    });
    const call = <T = unknown>(name: string, input: unknown) =>
      handlers.get(name)!(input, context) as Promise<T>;
    const added = await call<ReturnType<typeof addDesignComment.output.parse>>(
      "add_design_comment",
      {
        ...scope,
        artifactId: "page",
        text: "Bigger",
        target,
        expectedRevision: 1,
      },
    );
    expect(addDesignComment.output.safeParse(added).success).toBe(true);
    const listed = await call<ReturnType<typeof listDesignComments.output.parse>>(
      "list_design_comments",
      { ...scope, artifactId: "page" },
    );
    expect(listDesignComments.output.safeParse(listed).success).toBe(true);
    const resolved = await call<ReturnType<typeof resolveDesignComment.output.parse>>(
      "resolve_design_comment",
      {
        ...scope,
        artifactId: "page",
        commentId: added.commentId,
        resolution: "Done",
        expectedRevision: listed.revision,
      },
    );
    expect(resolveDesignComment.output.parse(resolved).comments[0].status).toBe("resolved");

    const tweaks = await call<ReturnType<typeof readDesignTweaks.output.parse>>(
      "read_design_tweaks",
      { ...scope, artifactId: "page" },
    );
    expect(readDesignTweaks.output.parse(tweaks).tweaks).toHaveLength(1);
    const snapshot = await service.snapshot(scope, context);
    const patched = await call<ReturnType<typeof patchDesignTweaks.output.parse>>(
      "patch_design_tweaks",
      {
        ...scope,
        artifactId: "page",
        values: { size: 5 },
        expectedRevision: snapshot.revision,
      },
    );
    expect(patchDesignTweaks.output.parse(patched).document?.html).toContain('{"size":5}');
  });
});
