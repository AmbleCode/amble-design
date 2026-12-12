import { describe, expect, it } from "vitest";
import { createSeam } from "./seam";

const artifact = {
  id: "landing",
  title: "Landing",
  kind: "page",
  revision: 2,
  bytes: 10,
  createdAt: 1_790_000_000_000,
  updatedAt: 1_790_000_100_000,
};

function seam(calls: { operation: string; input: Record<string, unknown> }[] = []) {
  let html = "<h1>one</h1>";
  return createSeam({
    scope: { projectId: "p", workspaceId: "w" },
    workspaceName: "Sample",
    starterHtml: "<!doctype html>",
    language: "es-MX",
    exportDesign: async () => {},
    openExternal: () => {},
    rpc: async (operation, input) => {
      calls.push({ operation, input });
      if (operation === "list_design_artifacts") return { revision: 7, artifacts: [artifact] };
      if (operation === "read_design_artifact") return { artifact, html };
      if (operation === "update_design_artifact") html = String(input.html);
      return {};
    },
  });
}

type Call = (...input: unknown[]) => Promise<unknown>;

/** The part of upstream's `window.codesign` these tests call. */
interface Api {
  snapshots: {
    listDesigns(): Promise<unknown[]>;
    openWorkspaceFolder: Call;
    checkWorkspaceFolder: Call;
  };
  files: { read(id: string, path: string): Promise<{ content: string }>; write: Call };
  settings: { addProvider: Call; onSomething(listener: () => void): () => void };
  config: { importCodexConfig: Call };
  codexOAuth: { login: Call };
  pickInputFiles: Call;
  generate: Call;
}

describe("window.codesign", () => {
  it("lists the workspace's designs and serves each as one HTML file", async () => {
    const api = seam().api as unknown as Api;
    expect((await api.snapshots.listDesigns())[0]).toMatchObject({
      id: "landing",
      name: "Landing",
    });
    expect((await api.files.read("landing", "index.html")).content).toBe("<h1>one</h1>");
    await expect(api.snapshots.checkWorkspaceFolder("landing")).resolves.toEqual({ exists: true });
    await expect(api.files.read("landing", "../secret")).rejects.toThrow("ENOENT");
  });

  it("reports the computer's language, so the interface can translate itself", async () => {
    const api = seam().api as unknown as { locale: { getCurrent(): Promise<string> } };
    await expect(api.locale.getCurrent()).resolves.toBe("es-MX");
  });

  it("writes through the revision-checked operation and refuses a stale write", async () => {
    const calls: { operation: string; input: Record<string, unknown> }[] = [];
    const api = seam(calls).api as unknown as Api;
    await expect(
      api.files.write("landing", "index.html", "x", { expectedContent: "stale" }),
    ).rejects.toThrow("changed");
    expect(calls.some((call) => call.operation === "update_design_artifact")).toBe(false);
    await api.files.write("landing", "index.html", "<h1>two</h1>");
    expect(calls.find((call) => call.operation === "update_design_artifact")?.input).toMatchObject({
      artifactId: "landing",
      expectedRevision: 7,
      projectId: "p",
      workspaceId: "w",
    });
  });

  it("does not pass a picture-only deck off as an editable one", async () => {
    const api = seam().api as unknown as { export: Call };
    await expect(
      api.export({ format: "pptx", renderMode: "native", designId: "landing", artifactSource: "" }),
    ).rejects.toThrow("Editable PowerPoint");
  });

  it("keeps the same objects and functions across reads, so screens do not reload forever", () => {
    const api = seam().api as unknown as Record<string, Record<string, unknown>>;
    for (const group of ["designSystems", "snapshots", "settings"]) {
      expect(api[group]).toBe(api[group]);
    }
    expect(api.settings!.addProvider).toBe(api.settings!.addProvider);
    expect(api.snapshots!.openWorkspaceFolder).toBe(api.snapshots!.openWorkspaceFolder);
  });

  it("refuses what Amble owns, so upstream screens cannot reach past the workspace", async () => {
    const api = seam().api as unknown as Api;
    for (const call of [
      () => api.settings.addProvider({}),
      () => api.config.importCodexConfig(),
      () => api.codexOAuth.login(),
      () => api.snapshots.openWorkspaceFolder("landing"),
      () => api.pickInputFiles(),
      () => api.generate({}),
    ]) {
      await expect(call()).rejects.toThrow("Amble handles this");
    }
    expect(typeof api.settings.onSomething(() => {})).toBe("function");
  });
});
