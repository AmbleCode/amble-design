import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { A11Y_MAX_FINDINGS } from "../../shared/a11y";
import { a11yOperationNames, checkDesignAccessibilityRpc } from "../../shared/actions/a11y";
import { createDesignService, type DesignService } from "../design-service";
import { registerA11yActions } from "./a11y";
import type { DesignActionContext } from "./context";

const scope = { projectId: "p", workspaceId: "w" };
const host = {
  paseo: {
    workspaces: {
      ref: (id: string) => ({ refresh: async () => ({ id, projectId: "p", archivingAt: null }) }),
    },
  },
} as unknown as PluginHandlerContext;

let dataDirectory: string;
let service: DesignService;
let check: (input: object) => Promise<any>;

beforeEach(async () => {
  dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-design-a11y-actions-"));
  service = createDesignService({ dataDirectory, now: () => 1_700_000_000_000 });
  const handlers = new Map<string, (input: unknown, context: unknown) => unknown>();
  registerA11yActions(
    { handle: ((c: { name: string }, h: never) => handlers.set(c.name, h)) as never },
    { service } as DesignActionContext,
  );
  expect([...handlers.keys()]).toEqual([...a11yOperationNames]);
  check = async (input) =>
    handlers.get("check_design_accessibility")!(checkDesignAccessibilityRpc.input.parse(input), host) as any;
});
afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
});

async function seed(html: string) {
  const snapshot = await service.snapshot(scope, host);
  await service.create(scope, host, { title: "Page", kind: "page", html, expectedRevision: snapshot.revision });
}

describe("check_design_accessibility", () => {
  test("reports problems in the stored design and the report matches its contract", async () => {
    await seed('<!doctype html><html><body><img src="a.png"><a href="/x"></a></body></html>');
    const report = await check({ ...scope, artifactId: "page" });
    expect(checkDesignAccessibilityRpc.output.safeParse(report).success).toBe(true);
    expect(report.summary.errors).toBeGreaterThan(0);
    expect(report.findings.length).toBeLessThanOrEqual(A11Y_MAX_FINDINGS);
    expect(report.findings.some((finding: any) => finding.severity === "error")).toBe(true);
    expect(report.limits.length).toBeGreaterThan(0);
  });

  test("does not record a revision (read only)", async () => {
    await seed("<!doctype html><html><body><img src='a.png'></body></html>");
    const before = (await service.snapshot(scope, host)).revision;
    await check({ ...scope, artifactId: "page" });
    expect((await service.snapshot(scope, host)).revision).toBe(before);
  });

  test("a well formed page has no errors", async () => {
    await seed(
      '<!doctype html><html lang="en"><head><title>Hi</title></head><body><main><h1>Hello</h1><img src="a.png" alt="A cat"></main></body></html>',
    );
    const report = await check({ ...scope, artifactId: "page" });
    expect(report.summary.errors).toBe(0);
  });

  test("an unknown design is refused and bad ids fail the contract", async () => {
    await expect(check({ ...scope, artifactId: "ghost" })).rejects.toThrow("LYRE_DESIGN_ARTIFACT_NOT_FOUND");
    expect(checkDesignAccessibilityRpc.input.safeParse({ ...scope, artifactId: "../x" }).success).toBe(false);
    expect(checkDesignAccessibilityRpc.input.safeParse({ ...scope }).success).toBe(false);
  });
});
