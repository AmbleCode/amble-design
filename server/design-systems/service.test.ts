import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  designSystemOperationNames,
  designSystemPanelOperationNames,
} from "../../shared/actions/design-systems";
import { registerDesignSystemActions } from "../actions/design-systems";
import { createDesignService } from "../design-service";
import { createDesignFileStore } from "../files/store";
import { createDesignPresetStore } from "../presets";
import { loadDesignSystemCore } from "./core";
import { createDesignSystemService, type SystemRenderCheck } from "./service";

const scope = { projectId: "p", workspaceId: "w" };
const context = {
  amble: {
    workspaces: {
      ref: (id: string) => ({ refresh: async () => ({ id, projectId: "p", archivingAt: null }) }),
    },
  },
} as unknown as PluginHandlerContext;

test("registers one handler for every design-system operation", () => {
  const handled: string[] = [];
  registerDesignSystemActions(
    { handle: ((contract: { name: string }) => handled.push(contract.name)) as never },
    {} as never,
  );
  expect(handled.sort()).toEqual(
    [...designSystemOperationNames, ...designSystemPanelOperationNames].sort(),
  );
});

// The library comes from the generated bundle; build it with tools/codesign-ui/build.mjs.
const core = loadDesignSystemCore();

describe.skipIf(!core)("design-system library", () => {
  let dataDirectory: string;
  beforeEach(async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-systems-"));
  });
  afterEach(async () => {
    await rm(dataDirectory, { recursive: true, force: true });
  });

  function setup(render?: SystemRenderCheck) {
    const service = createDesignService({ dataDirectory });
    const files = createDesignFileStore({ dataDirectory, service });
    const systems = createDesignSystemService({
      dataDirectory,
      core: core!,
      service,
      files,
      presets: createDesignPresetStore(),
      render,
    });
    return { service, files, systems };
  }

  async function design(service: ReturnType<typeof setup>["service"]) {
    const { revision } = await service.snapshot(scope, context);
    const state = await service.create(scope, context, {
      title: "Page",
      kind: "page",
      html: "<!doctype html><p>x</p>",
      expectedRevision: revision,
    });
    return state.document!.artifact.id;
  }

  test("lists the built-ins, keeps them read-only and copies one", async () => {
    const { systems } = setup();
    const { systems: listed } = await systems.list(scope, context);
    expect(listed).toHaveLength(25);
    expect(listed.map((system) => system.id)).toEqual(
      expect.arrayContaining(["builtin:ibm", "builtin:vercel", "builtin:stripe", "builtin:airbnb"]),
    );
    const specimen = await systems.read(scope, context, "builtin:airbnb");
    expect(specimen.previewSource).toBe(core!.builtinFiles["airbnb/App.jsx"]);
    await expect(
      systems.write(scope, context, { id: "builtin:ibm", file: "DESIGN.md", content: "x" }),
    ).rejects.toThrow("LYRE_DESIGN_SYSTEM_READ_ONLY");
    const copy = await systems.fork(scope, context, "builtin:ibm");
    expect(copy.system).toMatchObject({ name: "IBM copy", builtin: false });
  });

  test("resets a personal sample using its current revision and retains the tokens", async () => {
    const { systems } = setup();
    const created = await systems.create(scope, context, { name: "Mine" });
    const id = created.system.id;
    const edited = await systems.write(scope, context, {
      id,
      file: "App.jsx",
      content: "function App() { return <p>Custom sample</p>; }",
      expectedFingerprint: created.fingerprint,
    });
    await expect(systems.resetSample(scope, context, {
      id, expectedFingerprint: created.fingerprint,
    })).rejects.toThrow("LYRE_DESIGN_REVISION_CONFLICT");
    const reset = await systems.resetSample(scope, context, {
      id, expectedFingerprint: edited.fingerprint,
    });
    expect(reset.designMd).toBe(edited.designMd);
    expect(reset.previewSource).toBe(created.previewSource);
    expect(reset.system.sampleMode).toBe("generated");
  });

  test("creates, edits, exports, imports and deletes a personal system", async () => {
    const { systems } = setup();
    const created = await systems.create(scope, context, { name: "Mine" });
    const id = created.system.id;
    expect((await systems.validate(scope, context, id)).system.status).toBe("ready");

    const edited = await systems.write(scope, context, {
      id,
      file: "DESIGN.md",
      content: created.designMd.replace("#28665c", "#112233"),
      expectedFingerprint: created.fingerprint,
    });
    expect(edited.previewSource).toContain("#112233");
    await expect(
      systems.write(scope, context, {
        id,
        file: "App.jsx",
        content: "x",
        expectedFingerprint: created.fingerprint,
      }),
    ).rejects.toThrow("LYRE_DESIGN_REVISION_CONFLICT");

    const exported = await systems.export(scope, context, id);
    const imported = await systems.import(scope, context, {
      designMd: exported.content,
      name: "Again",
    });
    expect(imported.system.name).toBe("Again");
    await systems.remove(scope, context, id);
    await expect(systems.read(scope, context, id)).rejects.toThrow("LYRE_DESIGN_");
  });

  test("leaves a hand-edited sample a draft until it can be rendered", async () => {
    const plain = setup();
    const { system } = await plain.systems.create(scope, context, { name: "Custom" });
    await plain.systems.write(scope, context, {
      id: system.id,
      file: "App.jsx",
      content: "function App() { return null; }",
    });
    const unchecked = await plain.systems.validate(scope, context, system.id);
    expect(unchecked.renderChecked).toBe(false);
    expect(unchecked.system.status).toBe("draft");

    const rendered = setup(async () => ({ ok: true, issues: [], screenshot: null }));
    const checked = await rendered.systems.validate(scope, context, system.id);
    expect(checked.renderChecked).toBe(true);
    expect(checked.system.status).toBe("ready");
  });

  test("applies a system to a design without overwriting, and imports it back", async () => {
    const { service, files, systems } = setup();
    const artifactId = await design(service);
    expect(await systems.apply(scope, context, "builtin:vercel", artifactId)).toEqual({
      files: ["DESIGN.md"],
    });
    await expect(systems.apply(scope, context, "builtin:ibm", artifactId)).rejects.toThrow(
      "LYRE_DESIGN_FILE_EXISTS",
    );
    expect((await files.list(scope, context, artifactId)).map((file) => file.path)).toEqual([
      "DESIGN.md",
    ]);
    const imported = await systems.import(scope, context, { artifactId });
    expect(imported.system.name).toBe("Page system");
  });

  test("mirrors a system into one editor design", async () => {
    const { service, systems } = setup();
    const { system } = await systems.create(scope, context, { name: "Edit me" });
    const first = await systems.openEditor(scope, context, system.id);
    expect(await systems.openEditor(scope, context, system.id)).toEqual(first);
    await systems.write(scope, context, {
      id: system.id,
      file: "App.jsx",
      content: "function App() { return <p>new</p>; }",
    });
    expect((await service.read(scope, context, first.artifactId)).html).toContain("new");
    expect((await systems.read(scope, context, system.id)).system.sessionDesignId).toBe(
      first.artifactId,
    );
    await systems.remove(scope, context, system.id);
    expect((await service.snapshot(scope, context)).artifacts).toEqual([]);
  });
});
