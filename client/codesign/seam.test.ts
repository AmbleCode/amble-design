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

function seam(
  calls: { operation: string; input: Record<string, unknown> }[] = [],
  files = new Map<string, { content: string; encoding: "utf8" | "base64"; updatedAt: number }>(),
  exported: string[] = [],
  notice?: { path: string; exportWarnings?: string[] },
  outside: { preview?: Record<string, unknown> } = {},
) {
  let html = "<h1>one</h1>";
  let clock = 1_790_000_200_000;
  let preview: Record<string, unknown> = { mode: null, url: null };
  return createSeam({
    scope: { projectId: "p", workspaceId: "w" },
    workspaceName: "Sample",
    starterHtml: "<!doctype html>",
    language: "es-MX",
    exportDesign: async (format) => {
      exported.push(format);
      return notice;
    },
    openExternal: () => {},
    pickFiles: async () => [{ name: "DESIGN.md", dataBase64: btoa("# Ours") }],
    saveText: (filename, content) =>
      calls.push({ operation: "save", input: { filename, content } }),
    rpc: async (operation, input) => {
      calls.push({ operation, input });
      if (operation === "list_design_files") {
        return {
          files: [...files].map(([path, file]) => ({
            path,
            bytes: file.content.length,
            updatedAt: file.updatedAt,
            encoding: file.encoding,
          })),
        };
      }
      if (operation === "read_design_file") return files.get(String(input.path));
      if (operation === "write_design_file") {
        const content = String(input.content);
        const encoding = input.encoding === "base64" ? "base64" : "utf8";
        files.set(String(input.path), { content, encoding, updatedAt: (clock += 1) });
        return { path: input.path, bytes: content.length, updatedAt: clock, encoding };
      }
      if (operation === "get_design_preview") return outside.preview ?? preview;
      if (operation === "set_design_preview") {
        preview = { mode: input.mode, url: input.url };
        return preview;
      }
      if (operation === "list_design_systems") return { systems: [] };
      if (operation === "list_design_presets") {
        return { systems: [{ id: "acme", name: "Acme", summary: "Plain and square." }] };
      }
      if (operation === "get_design_preset") {
        const path = String(input.path ?? "DESIGN.md");
        return {
          preset: { files: ["DESIGN.md", "components.html"] },
          file: { path, mediaType: "text/plain", content: `content of ${path}` },
        };
      }
      if (operation === "export_design_system") return { filename: "DESIGN.md", content: "# Ours" };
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

  it("asks for an editable deck by its own format, never the picture one", async () => {
    const formats: string[] = [];
    const api = seam([], new Map(), formats).api as unknown as { export: Call };
    const request = { format: "pptx", designId: "landing", artifactSource: "" };
    await api.export({ ...request, renderMode: "native" });
    await api.export(request);
    expect(formats).toEqual(["pptx-editable", "pptx"]);
  });

  it("passes on what an export saved and warns about, for the interface's toast", async () => {
    const notice = { path: "deck.pptx", exportWarnings: ["A font was replaced."] };
    const api = seam([], new Map(), [], notice).api as unknown as { export: Call };
    await expect(
      api.export({ format: "pptx", designId: "landing", artifactSource: "" }),
    ).resolves.toEqual({ status: "saved", ...notice });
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

describe("files kept beside a design", () => {
  interface Files {
    files: {
      list(id: string): Promise<{ path: string }[]>;
      listDir(id: string, dir?: string): Promise<{ name: string; type: string }[]>;
      read(id: string, path: string): Promise<{ content: string; kind: string }>;
      write(id: string, path: string, content: string): Promise<unknown>;
      importToWorkspace(input: unknown): Promise<{ path: string }[]>;
      onChanged(listener: (event: { designId: string }) => void): () => void;
    };
  }

  it("lists them by folder, reads text and serves binary files by address", async () => {
    const files = new Map([
      ["DESIGN.md", { content: "# Brief", encoding: "utf8" as const, updatedAt: 1 }],
      ["assets/logo.png", { content: "QUJD", encoding: "base64" as const, updatedAt: 2 }],
    ]);
    const made = seam([], files);
    const api = made.api as unknown as Files;
    expect((await api.files.list("landing")).map((file) => file.path)).toEqual([
      "index.html",
      "DESIGN.md",
      "assets/logo.png",
    ]);
    expect(await api.files.listDir("landing")).toMatchObject([
      { name: "index.html", type: "file" },
      { name: "DESIGN.md", type: "file" },
      { name: "assets", type: "directory" },
    ]);
    expect(await api.files.read("landing", "DESIGN.md")).toMatchObject({
      content: "# Brief",
      kind: "design-system",
    });
    expect((await api.files.read("landing", "assets/logo.png")).content).toBe("");
    expect(made.assetUrl("landing", "assets/logo.png")).toBe("data:image/png;base64,QUJD");
  });

  it("never replaces a file when the person drops another with the same name", async () => {
    const files = new Map([
      ["assets/a.png", { content: "QQ==", encoding: "base64" as const, updatedAt: 1 }],
    ]);
    const api = seam([], files).api as unknown as Files;
    const [added] = await api.files.importToWorkspace({
      designId: "landing",
      source: "canvas",
      blobs: [{ name: "a.png", dataBase64: "Qg==" }],
    });
    expect(added?.path).toBe("assets/a (2).png");
    expect(files.get("assets/a.png")?.content).toBe("QQ==");
  });

  it("tells the screen when an agent changes a file without changing the page", async () => {
    const files = new Map([
      ["DESIGN.md", { content: "one", encoding: "utf8" as const, updatedAt: 1 }],
    ]);
    const made = seam([], files);
    const api = made.api as unknown as Files;
    const changed: string[] = [];
    api.files.onChanged((event) => changed.push(event.designId));
    await made.poll();
    await api.files.read("landing", "DESIGN.md");
    await made.poll();
    expect(changed).toEqual([]);
    files.set("DESIGN.md", { content: "two", encoding: "utf8", updatedAt: 2 });
    await made.poll();
    expect(changed).toEqual(["landing"]);
  });
});

describe("design systems", () => {
  interface Systems {
    designSystems: {
      list(): Promise<{ id: string; builtin: boolean }[]>;
      export(id: string): Promise<string>;
    };
  }

  it("keeps the bundled systems in the library and downloads exports", async () => {
    const calls: { operation: string; input: Record<string, unknown> }[] = [];
    const api = seam(calls).api as unknown as Systems;
    expect(await api.designSystems.list()).toMatchObject([{ id: "acme", builtin: true }]);
    await api.designSystems.export("builtin:ibm");
    expect(calls.find((call) => call.operation === "save")?.input).toEqual({
      filename: "DESIGN.md",
      content: "# Ours",
    });
  });
});

describe("bundled design systems", () => {
  it("opens one with its spec and its preview", async () => {
    const api = seam().api as unknown as {
      designSystems: {
        get(id: string): Promise<{
          system: { description: string };
          designMd: string;
          previewSource: string;
        }>;
      };
    };
    const found = await api.designSystems.get("acme");
    expect(found.system.description).toBe("Plain and square.");
    expect(found.designMd).toBe("content of DESIGN.md");
    expect(found.previewSource).toBe("content of components.html");
  });
});

describe("a preview setting changed outside the open studio", () => {
  it("is noticed by the next poll and taken when the list is read again", async () => {
    const outside: { preview?: Record<string, unknown> } = {};
    const made = seam([], new Map(), [], undefined, outside);
    const api = made.api as unknown as {
      snapshots: { listDesigns(): Promise<{ previewUrl: string | null }[]> };
      files: { list(designId: string): Promise<unknown> };
    };
    await api.snapshots.listDesigns();
    // Opening the design is what lists its files.
    await api.files.list("landing");
    expect(await made.poll()).toBe(false);

    outside.preview = { mode: "connected-url", url: "http://127.0.0.1:5173/" };
    expect(await made.poll()).toBe(true);
    expect((await api.snapshots.listDesigns())[0]).toMatchObject({
      previewUrl: "http://127.0.0.1:5173/",
    });
    expect(await made.poll()).toBe(false);
  });
});
