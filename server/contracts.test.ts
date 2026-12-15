import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { registerDesignActions } from "./actions";
import { registerDesignSystemActions } from "./actions/design-systems";
import { loadDesignSystemCore } from "./design-systems/core";
import { createDesignService } from "./design-service";
import { createDesignPresetStore } from "./presets";

/**
 * The panel parses every result with the operation's declared output, which the host does not. A
 * field the server adds and the contract does not name reaches the person as a raw error.
 */

const scope = { projectId: "p", workspaceId: "w" };
const host = {
  paseo: {
    workspaces: {
      ref: (id: string) => ({ refresh: async () => ({ id, projectId: "p", archivingAt: null }) }),
    },
  },
} as unknown as PluginHandlerContext;

interface Contract {
  name: string;
  input: { parse(value: unknown): unknown };
  output: { parse(value: unknown): unknown };
}
type Handler = (input: unknown, context: unknown) => unknown;
/** The parts of the results that a later call needs. */
interface Result {
  revision: number;
  document: { artifact: { id: string } };
  system: { id: string };
  designMd: string;
  files: unknown[];
}

// The generated bundle holds the library; build it with tools/codesign-ui/build.mjs.
describe.skipIf(!loadDesignSystemCore())("operation results match their contracts", () => {
  let dataDirectory: string;
  const operations = new Map<string, { contract: Contract; handler: Handler }>();
  const server = {
    handle: ((contract: Contract, handler: Handler) =>
      operations.set(contract.name, { contract, handler })) as never,
  };

  async function call(name: string, input: object): Promise<Result> {
    const { contract, handler } = operations.get(name)!;
    const result = await handler(contract.input.parse({ ...scope, ...input }), host);
    contract.output.parse(result);
    return result as Result;
  }

  beforeAll(async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-contracts-"));
    const service = createDesignService({ dataDirectory });
    const presets = createDesignPresetStore();
    registerDesignActions(server, service, { dataDirectory, presets });
    registerDesignSystemActions(
      server,
      { dataDirectory, service, presets },
      { render: async () => null },
    );
  });
  afterAll(async () => {
    await rm(dataDirectory, { recursive: true, force: true });
  });

  async function design(title: string): Promise<string> {
    const { revision } = await call("list_design_artifacts", {});
    const made = await call("create_design_artifact", {
      title,
      kind: "page",
      html: "<!doctype html><h1>Title</h1>",
      expectedRevision: revision,
    });
    return made.document.artifact.id;
  }

  test("files and preview sources", async () => {
    const artifactId = await design("Files");
    await call("write_design_file", { artifactId, path: "notes.md", content: "# Notes\n" });
    await call("list_design_files", { artifactId });
    await call("read_design_file", { artifactId, path: "notes.md" });
    await call("preview_design_file", { artifactId, path: "notes.md" });
    await call("delete_design_file", { artifactId, path: "notes.md" });
    await call("set_design_preview", {
      artifactId,
      mode: "connected-url",
      url: "http://127.0.0.1:5173/",
    });
    await call("get_design_preview", { artifactId });
    await call("detect_design_preview", { artifactId });
    const seeded = await call("seed_design_demo", { artifactId, demoId: "daymark" });
    expect(seeded.files.length).toBeGreaterThan(0);
  });

  test("design systems", async () => {
    const artifactId = await design("Systems");
    await call("list_design_systems", {});
    await call("read_design_system", { id: "builtin:ibm" });
    const made = await call("create_design_system", { name: "Mine" });
    const id = made.system.id;
    await call("fork_design_system", { id: "builtin:vercel" });
    await call("write_design_system_file", { id, file: "DESIGN.md", content: made.designMd });
    await call("validate_design_system", { id });
    await call("update_design_system", { id, name: "Renamed", description: "" });
    await call("apply_design_system", { id, artifactId });
    await call("import_design_system", { artifactId, name: "Imported" });
    await call("export_design_system", { id });
    await call("open_design_system_editor", { id });
    await call("list_design_systems", {});
    await call("delete_design_system", { id });
  });

  test("UI kit handoff", async () => {
    const artifactId = await design("Kit");
    await call("decompose_to_ui_kit", {
      artifactId,
      slug: "kit",
      indexHtml: "<!doctype html><h1>Title</h1>",
      components: [{ name: "Title", filename: "Title.tsx", source: "export const Title = 1;\n" }],
      tokens: [{ name: "accent", value: "#28665c", category: "color" }],
    });
    await call("verify_ui_kit_parity", { artifactId, slug: "kit" });
  });
});
