import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  detectDesignPreview,
  getDesignPreview,
  previewDesignFile,
  previewOperationNames,
  previewPanelOperationNames,
  seedDesignDemo,
  setDesignPreview,
} from "../../shared/actions/preview";
import { createDesignService, type DesignService } from "../design-service";
import { loadDemoInputs } from "../preview/demo";
import { loadDocumentPreview } from "../preview/document";
import { normalizePreview } from "../preview/store";
import type { DesignActionContext } from "./context";
import { registerPreviewActions } from "./preview";

const scope = { projectId: "p", workspaceId: "w" };
const host = {
  paseo: {
    workspaces: {
      ref: (id: string) => ({ refresh: async () => ({ id, projectId: "p", archivingAt: null }) }),
    },
  },
} as unknown as PluginHandlerContext;

type Handler = (input: unknown, context: unknown) => unknown;
let dataDirectory: string;
let service: DesignService;
let handlers: Map<string, Handler>;

function register(extra: Partial<DesignActionContext> = {}) {
  handlers = new Map();
  registerPreviewActions(
    { handle: ((c: { name: string }, h: Handler) => handlers.set(c.name, h)) as never },
    { service, presets: {} as never, dataDirectory, ...extra },
  );
}
const call = async (
  contract: { name: string; input: { parse(value: unknown): unknown } },
  input: object,
) => (await handlers.get(contract.name)!(contract.input.parse(input), host)) as any;

beforeEach(async () => {
  dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-design-preview-actions-"));
  service = createDesignService({ dataDirectory, now: () => 1_700_000_000_000 });
  const snapshot = await service.snapshot(scope, host);
  await service.create(scope, host, {
    title: "Landing",
    kind: "page",
    html: "<!doctype html><html><body>Hi</body></html>",
    expectedRevision: snapshot.revision,
  });
  register();
});
afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
});

const target = { ...scope, artifactId: "landing" };

describe("normalizePreview", () => {
  test("managed-file and none drop any url", () => {
    expect(normalizePreview({ mode: "managed-file", url: "http://x" })).toEqual({
      mode: "managed-file",
      url: null,
    });
    expect(normalizePreview({ mode: null, url: "http://x" })).toEqual({ mode: null, url: null });
  });

  test("connected-url needs a plain http or https address and is normalised", () => {
    expect(normalizePreview({ mode: "connected-url", url: "http://localhost:5173" })).toEqual({
      mode: "connected-url",
      url: "http://localhost:5173/",
    });
    for (const url of [null, "", "not a url", "ftp://host/", "javascript:alert(1)", "file:///x"]) {
      expect(() => normalizePreview({ mode: "connected-url", url })).toThrow(
        "LYRE_DESIGN_PREVIEW_URL_INVALID",
      );
    }
  });

  test("addresses with credentials are refused", () => {
    expect(() =>
      normalizePreview({ mode: "connected-url", url: "http://user:pw@localhost:3000/" }),
    ).toThrow("LYRE_DESIGN_PREVIEW_URL_INVALID");
    expect(() =>
      normalizePreview({ mode: "external-app", url: "https://user@example.com/" }),
    ).toThrow("LYRE_DESIGN_PREVIEW_URL_INVALID");
  });

  test("external-app may have no address", () => {
    expect(normalizePreview({ mode: "external-app", url: null })).toEqual({
      mode: "external-app",
      url: null,
    });
  });
});

describe("preview actions", () => {
  test("operation names split between agent and panel", () => {
    expect([...previewOperationNames]).toEqual(["get_design_preview", "set_design_preview"]);
    expect([...previewPanelOperationNames]).toEqual([
      "detect_design_preview",
      "seed_design_demo",
      "preview_design_file",
    ]);
    expect([...handlers.keys()].sort()).toEqual(
      [...previewOperationNames, ...previewPanelOperationNames].sort(),
    );
  });

  test("a design starts with no preview source and set/get round trip", async () => {
    expect(await call(getDesignPreview, target)).toEqual({ mode: null, url: null });
    const set = await call(setDesignPreview, {
      ...target,
      mode: "connected-url",
      url: "http://127.0.0.1:5173",
    });
    expect(set).toEqual({ mode: "connected-url", url: "http://127.0.0.1:5173/" });
    expect(await call(getDesignPreview, target)).toEqual(set);
    await call(setDesignPreview, { ...target, mode: "managed-file", url: null });
    expect(await call(getDesignPreview, target)).toEqual({ mode: "managed-file", url: null });
  });

  test("an invalid address is refused and the saved setting stays", async () => {
    await call(setDesignPreview, { ...target, mode: "connected-url", url: "http://localhost:3000" });
    await expect(
      call(setDesignPreview, { ...target, mode: "connected-url", url: "gopher://x" }),
    ).rejects.toThrow("LYRE_DESIGN_PREVIEW_URL_INVALID");
    expect((await call(getDesignPreview, target)).url).toBe("http://localhost:3000/");
  });

  test("the contract rejects unknown modes, long urls and extra keys", () => {
    const parse = (value: object) => setDesignPreview.input.safeParse({ ...target, ...value });
    expect(parse({ mode: "weird", url: null }).success).toBe(false);
    expect(parse({ mode: "connected-url", url: "http://a/" + "x".repeat(2000) }).success).toBe(
      false,
    );
    expect(parse({ mode: "none", url: null, extra: 1 }).success).toBe(false);
    expect(previewDesignFile.input.safeParse({ ...target, path: "../etc/passwd" }).success).toBe(
      false,
    );
  });

  test("previews are per design and an unknown design is refused", async () => {
    await expect(call(getDesignPreview, { ...scope, artifactId: "missing" })).rejects.toThrow(
      "LYRE_DESIGN_ARTIFACT_NOT_FOUND",
    );
    await expect(
      call(setDesignPreview, { ...scope, artifactId: "missing", mode: "none", url: null }),
    ).rejects.toThrow("LYRE_DESIGN_ARTIFACT_NOT_FOUND");
  });

  test("detect checks the design exists before probing", async () => {
    await expect(call(detectDesignPreview, { ...scope, artifactId: "missing" })).rejects.toThrow(
      "LYRE_DESIGN_ARTIFACT_NOT_FOUND",
    );
  });

  test("storage-backed handlers report missing storage without a data directory", async () => {
    register({ dataDirectory: undefined });
    await expect(call(getDesignPreview, target)).rejects.toThrow("LYRE_DESIGN_STORAGE_UNAVAILABLE");
    await expect(call(setDesignPreview, { ...target, mode: "none", url: null })).rejects.toThrow(
      "LYRE_DESIGN_STORAGE_UNAVAILABLE",
    );
  });

  // Both need the generated upstream bundle; without it they report that, and with it they validate.
  test.skipIf(loadDemoInputs() !== null)("seed_design_demo reports a missing build", async () => {
    await expect(call(seedDesignDemo, { ...target, demoId: "x" })).rejects.toThrow(
      "LYRE_DESIGN_BUILD_MISSING",
    );
  });

  test.skipIf(loadDocumentPreview() !== null)(
    "preview_design_file reports a missing build",
    async () => {
      await expect(call(previewDesignFile, { ...target, path: "a.docx" })).rejects.toThrow(
        "LYRE_DESIGN_BUILD_MISSING",
      );
    },
  );

  test.skipIf(loadDemoInputs() === null)("seed_design_demo rejects an unknown pack", async () => {
    await expect(call(seedDesignDemo, { ...target, demoId: "no-such-pack" })).rejects.toThrow(
      "LYRE_DESIGN_DEMO_UNKNOWN",
    );
  });
});
