import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginRpcContract } from "@amble/plugin";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  exportDesign,
  extractDesignTokensRpc,
  getExportCapabilities,
  getWorkspaceDesignSystem,
  setWorkspaceDesignSystem,
  streamDOperationNames,
  streamDPanelOperationNames,
  validateDesignMdRpc,
} from "../../shared/actions/stream-d";
import { exportFileOperationNames } from "../../shared/actions/export-file";
import type { DesignService } from "../design-service";
import { createDesignPresetStore } from "../presets";
import { registerStreamDActions } from "./stream-d";

const scope = { projectId: "project-1", workspaceId: "workspace-1" };
const host = {
  amble: {
    workspaces: {
      ref: (id: string) => ({
        refresh: async () => ({ id, projectId: scope.projectId, archivingAt: null }),
      }),
    },
  },
} as unknown as PluginHandlerContext;

const DOC = `# System\n\n${["Theme", "Colors", "Type", "Layout", "Components", "Motion", "Rules"]
  .map((name) => `## ${name}\n\nAccent #c96442.\n`)
  .join("\n")}`;

type Handler = (input: unknown, context: PluginHandlerContext) => Promise<unknown> | unknown;

function register(dataDirectory?: string) {
  const handlers = new Map<string, { contract: PluginRpcContract; handler: Handler }>();
  registerStreamDActions(
    {
      handle: ((contract: PluginRpcContract, handler: Handler) =>
        handlers.set(contract.name, { contract, handler })) as never,
    },
    { service: {} as DesignService, presets: createDesignPresetStore(), dataDirectory },
  );
  async function call<Contract extends PluginRpcContract>(
    contract: Contract,
    input: unknown,
  ): Promise<unknown> {
    const entry = handlers.get(contract.name)!;
    const parsed = await contract.input.parseAsync(input);
    return contract.output.parseAsync(await entry.handler(parsed, host));
  }
  return { handlers, call };
}

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "amble-design-d-"));
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("stream D contracts", () => {
  test("agent metadata sits on the four baton and token operations only", () => {
    const contracts = [
      getWorkspaceDesignSystem,
      setWorkspaceDesignSystem,
      validateDesignMdRpc,
      extractDesignTokensRpc,
    ];
    expect(contracts.map((contract) => contract.name)).toEqual([...streamDOperationNames]);
    for (const contract of contracts) {
      expect(contract.agent?.title).toBeTruthy();
      expect(contract.agent?.description.length).toBeGreaterThan(80);
    }
    expect(extractDesignTokensRpc.agent?.description).toMatch(/DESIGN\.md/u);
    for (const contract of [exportDesign, getExportCapabilities]) {
      expect(contract.agent).toBeUndefined();
      expect(streamDPanelOperationNames).toContain(contract.name);
    }
  });

  test("inputs are strict and bounded", () => {
    expect(extractDesignTokensRpc.input.safeParse({ ...scope, source: "" }).success).toBe(false);
    expect(
      extractDesignTokensRpc.input.safeParse({ ...scope, source: "a".repeat(512_001) }).success,
    ).toBe(false);
    expect(
      extractDesignTokensRpc.input.safeParse({ ...scope, source: ":root{}", url: "https://x" })
        .success,
    ).toBe(false);
    expect(
      extractDesignTokensRpc.input.safeParse({ ...scope, source: ":root{}", format: "tailwind" })
        .success,
    ).toBe(true);
    expect(setWorkspaceDesignSystem.input.safeParse({ ...scope, content: "x" }).success).toBe(
      false,
    );
    expect(
      setWorkspaceDesignSystem.input.safeParse({ ...scope, content: "x", expectedRevision: -1 })
        .success,
    ).toBe(false);
    expect(
      exportDesign.input.safeParse({ ...scope, artifactId: "a", format: "pptx" }).success,
    ).toBe(false);
    expect(
      exportDesign.input.safeParse({
        ...scope,
        artifactId: "a",
        format: "png",
        viewport: { width: 10, height: 600 },
      }).success,
    ).toBe(false);
    expect(
      exportDesign.input.safeParse({
        ...scope,
        artifactId: "a",
        format: "png",
        viewport: { width: 1280, height: 800 },
      }).success,
    ).toBe(true);
  });
});

describe("stream D handlers", () => {
  test("registers every operation even without a data directory, and refuses storage then", async () => {
    const { handlers, call } = register(undefined);
    expect([...handlers.keys()].sort()).toEqual(
      [...streamDOperationNames, ...streamDPanelOperationNames, ...exportFileOperationNames].sort(),
    );
    await expect(call(getWorkspaceDesignSystem, scope)).rejects.toThrow(
      /LYRE_DESIGN_STORAGE_UNAVAILABLE/u,
    );
    // Pure operations need no storage.
    const checked = (await call(validateDesignMdRpc, { ...scope, content: DOC })) as {
      ok: boolean;
    };
    expect(checked.ok).toBe(true);
  });

  test("baton round trip through the contracts", async () => {
    const { call } = register(directory);
    const empty = (await call(getWorkspaceDesignSystem, scope)) as {
      exists: boolean;
      revision: number;
    };
    expect(empty).toMatchObject({ exists: false, revision: 0 });
    const saved = (await call(setWorkspaceDesignSystem, {
      ...scope,
      content: DOC,
      expectedRevision: 0,
      source: { kind: "preset", presetId: "claude" },
    })) as { revision: number; content: string };
    expect(saved).toMatchObject({ revision: 1, content: DOC });
    await expect(
      call(setWorkspaceDesignSystem, { ...scope, content: DOC, expectedRevision: 0 }),
    ).rejects.toThrow(/LYRE_DESIGN_REVISION_CONFLICT/u);
    const stored = (await call(validateDesignMdRpc, scope)) as { summary: { sections: string[] } };
    expect(stored.summary.sections).toHaveLength(7);
    const text = (await call(validateDesignMdRpc, { ...scope, content: "# Only\n" })) as {
      ok: boolean;
    };
    expect(text.ok).toBe(false);
  });

  test("extracts tokens from each source format", async () => {
    const { call } = register(directory);
    const css = (await call(extractDesignTokensRpc, {
      ...scope,
      source: ":root{--accent:#c96442;--radius-md:8px}",
    })) as {
      format: string;
      colors: { hex: string }[];
      designMdFrontmatter: string;
    };
    expect(css.format).toBe("css");
    expect(css.colors[0].hex).toBe("#c96442");
    expect(css.designMdFrontmatter).toContain("rounded:");
    const dtcg = (await call(extractDesignTokensRpc, {
      ...scope,
      source: '{"c":{"$type":"color","a":{"$value":"#fff"}}}',
    })) as { format: string };
    expect(dtcg.format).toBe("dtcg");
    await expect(
      call(extractDesignTokensRpc, { ...scope, source: "x".repeat(10), format: "dtcg" }),
    ).resolves.toMatchObject({
      warnings: [{ code: "dtcg.invalid-json" }],
    });
  });
});
