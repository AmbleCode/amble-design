import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { designAgentOperationNames, exportDesignTokensRpc } from "../../shared/actions";
import { createDesignService, type DesignService } from "../design-service";
import { registerTokenExportActions, TOKEN_EXPORT_INPUT_CODE } from "./token-export";
import type { DesignActionContext } from "./context";

const scope = { projectId: "p", workspaceId: "w" };
const context = {
  paseo: {
    workspaces: {
      ref: (id: string) => ({ refresh: async () => ({ id, projectId: "p", archivingAt: null }) }),
    },
  },
} as unknown as PluginHandlerContext;

const HTML = `<!doctype html><html><head><style>:root{--brand:#112233;--radius-md:8px;--font-sans:Inter,sans-serif}</style></head><body><h1>Hi</h1></body></html>`;

let dataDirectory: string;
let service: DesignService;
type TokenExportResult = ReturnType<typeof exportDesignTokensRpc.output.parse>;
let call: (input: unknown) => Promise<TokenExportResult>;

beforeEach(async () => {
  dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-design-tokens-"));
  service = createDesignService({ dataDirectory, now: () => 1_700_000_000_000 });
  const handlers = new Map<string, (input: unknown, context: unknown) => unknown>();
  registerTokenExportActions(
    {
      handle: ((
        contract: { name: string },
        handler: (input: unknown, context: unknown) => unknown,
      ) => handlers.set(contract.name, handler)) as never,
    },
    { service } as DesignActionContext,
  );
  const handler = handlers.get("export_design_tokens")!;
  call = async (input) =>
    handler(exportDesignTokensRpc.input.parse(input), context) as TokenExportResult;
});

afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
});

async function seed(title: string, html: string) {
  const created = await service.create(scope, context, {
    title,
    kind: "page",
    html,
    expectedRevision: 1,
  });
  return created.document!.artifact.id;
}

describe("export_design_tokens", () => {
  test("is agent-visible and strict", () => {
    expect(designAgentOperationNames).toContain("export_design_tokens");
    const base = { ...scope, artifactId: "page", format: "css" };
    expect(exportDesignTokensRpc.input.safeParse(base).success).toBe(true);
    expect(exportDesignTokensRpc.input.safeParse({ ...base, format: "scss" }).success).toBe(false);
    expect(exportDesignTokensRpc.input.safeParse({ ...base, extra: 1 }).success).toBe(false);
    expect(exportDesignTokensRpc.input.safeParse({ ...base, artifactId: "../x" }).success).toBe(
      false,
    );
    expect(
      exportDesignTokensRpc.input.safeParse({ ...scope, source: "", format: "css" }).success,
    ).toBe(false);
  });

  test("exports the tokens of a stored design without changing it", async () => {
    const id = await seed("Page", HTML);
    const result = await call({ ...scope, artifactId: id, format: "tailwind" });
    expect(result).toMatchObject({ format: "tailwind", fileName: "theme.css", count: 3 });
    expect(result.content).toContain("--color-brand: #112233;");
    const after = await service.read(scope, context, id);
    expect(after.html).toBe(HTML);
    expect(after.artifact.revision).toBe(1);
  });

  test("converts pasted text, and needs exactly one input", async () => {
    const result = await call({ ...scope, source: ":root{--brand:#abcdef}", format: "dtcg" });
    expect(JSON.parse(result.content).color.brand.$value).toBe("#abcdef");
    await expect(call({ ...scope, format: "css" })).rejects.toThrow(TOKEN_EXPORT_INPUT_CODE);
    await expect(
      call({ ...scope, artifactId: "page", source: "x", format: "css" }),
    ).rejects.toThrow(TOKEN_EXPORT_INPUT_CODE);
  });

  test("a design with no tokens, a missing design and unreadable text fail clearly", async () => {
    const id = await seed("Plain", "<p>x</p>");
    await expect(call({ ...scope, artifactId: id, format: "css" })).rejects.toThrow(
      "LYRE_DESIGN_TOKENS_NONE",
    );
    await expect(call({ ...scope, artifactId: "missing", format: "css" })).rejects.toThrow();
    await expect(call({ ...scope, source: "just words", format: "css" })).rejects.toThrow(
      "LYRE_DESIGN_TOKENS_NONE",
    );
  });
});
