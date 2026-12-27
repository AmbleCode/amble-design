import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { DESIGN_FILE_MAX_BYTES } from "../../shared/actions/files";
import type { DesignSystemDetail, DesignSystemSummary } from "../../shared/actions/design-systems";
import { DESIGN_MAX_TITLE } from "../../shared/design";
import type { DesignPresetStore } from "../../shared/presets";
import type { DesignScope, DesignService } from "../design-service";
import type { DesignFileStore } from "../files/store";
import type { DesignSystemCore, Library, LibraryDetail, LibrarySystem } from "./core";
import { workspaceRoot } from "../project/folder";
import { replaceFile } from "../replace-file";

/** The rendering check, shaped like upstream's preview runtime. */
export interface SystemRenderRequest {
  /** Directory holding `path` and any assets it references. */
  workspaceRoot: string;
  path: "App.jsx";
  viewport: { width: number; height: number };
  steps: { action: "click" | "assert"; selector: string; visible?: boolean }[];
}

export interface SystemRenderResult {
  ok: boolean;
  issues: string[];
  /** A `data:image/...` URL used as the library thumbnail. */
  screenshot: string | null;
}

/** Resolves to null when this computer cannot render (no Chrome or Edge). */
export type SystemRenderCheck = (
  request: SystemRenderRequest,
) => Promise<SystemRenderResult | null>;

const PRIMARY = '[data-design-system-role="primary-button"]:not([disabled])';
const STEPS: SystemRenderRequest["steps"] = [
  { action: "click", selector: PRIMARY },
  { action: "assert", selector: PRIMARY, visible: true },
  { action: "click", selector: '[data-design-system="components.navigation"] button:first-child' },
];
const MAX_THUMBNAIL = 1_500_000;
const UUID = /^[a-f0-9]{8}-[a-f0-9-]{27}$/iu;
/** Sample styles upstream generates; an App.jsx equal to one of them was not hand edited. */
const TEMPLATE_STYLES = ["neutral", "ibm", "vercel", "stripe"];

export interface ImportSystemInput {
  artifactId?: string;
  designMd?: string;
  assets?: { path: string; content: string }[];
  name?: string;
}

function fail(code: string, detail: string): never {
  throw new Error(`${code}: ${detail}`);
}

/** Upstream reports plain errors; give each a diagnostic code without leaking host paths. */
async function coded<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      fail("LYRE_DESIGN_SYSTEM_NOT_FOUND", "That design system or one of its files is missing.");
    }
    const message = error instanceof Error ? error.message : String(error);
    if (message.startsWith("LYRE_")) throw error;
    fail("LYRE_DESIGN_SYSTEM_INVALID", message);
  }
}

async function walk(root: string, prefix = ""): Promise<string[]> {
  const entries = await readdir(path.join(root, prefix), { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...(await walk(root, relative)));
    else if (entry.isFile()) files.push(relative);
  }
  return files;
}

async function inTemporaryDirectory<T>(run: (directory: string) => Promise<T>): Promise<T> {
  // Upstream's library refuses any linked path segment, and macOS's temp directory is one.
  const directory = await realpath(await mkdtemp(path.join(tmpdir(), "amble-design-system-")));
  try {
    return await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export function createDesignSystemService(options: {
  dataDirectory: string;
  core: DesignSystemCore;
  service: DesignService;
  files: DesignFileStore;
  presets: DesignPresetStore;
  render?: SystemRenderCheck;
}) {
  const { core, service, files, presets, render } = options;
  let opened: Promise<Library> | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  async function open(): Promise<Library> {
    await mkdir(options.dataDirectory, { recursive: true });
    const base = await realpath(options.dataDirectory);
    const builtinRoot = path.join(base, "design-systems-builtin");
    for (const [name, content] of Object.entries(core.builtinFiles)) {
      const file = path.join(builtinRoot, name);
      if ((await readFile(file, "utf8").catch(() => null)) === content) continue;
      await replaceFile(file, content);
    }
    return new core.DesignSystemLibrary({ root: path.join(base, "design-systems"), builtinRoot });
  }

  /** Every operation checks the workspace scope first; the library itself is one per computer. */
  async function run<T>(
    scope: DesignScope,
    context: PluginHandlerContext,
    operation: (library: Library) => Promise<T>,
  ): Promise<T> {
    await service.snapshot(scope, context);
    const next = queue.then(() =>
      coded(async () => {
        opened ??= open().catch((error) => {
          opened = null;
          throw error;
        });
        return operation(await opened);
      }),
    );
    queue = next.catch(() => undefined);
    return next;
  }

  // A mirror design belongs to one workspace, so the stored link names the workspace too.
  const link = (scope: DesignScope, artifactId: string) =>
    JSON.stringify([scope.projectId, scope.workspaceId, artifactId]);
  function linked(scope: DesignScope, stored: string | null): string | null {
    if (!stored) return null;
    try {
      const [project, workspace, artifactId] = JSON.parse(stored) as string[];
      return project === scope.projectId && workspace === scope.workspaceId
        ? (artifactId ?? null)
        : null;
    } catch {
      return null;
    }
  }

  async function summary(
    scope: DesignScope,
    context: PluginHandlerContext,
    system: LibrarySystem,
  ): Promise<DesignSystemSummary> {
    const { workspacePath: _hostPath, ...rest } = system;
    let sessionDesignId = linked(scope, system.sessionDesignId);
    if (sessionDesignId) {
      const { artifacts } = await service.snapshot(scope, context);
      if (!artifacts.some((artifact) => artifact.id === sessionDesignId)) sessionDesignId = null;
    }
    return { ...rest, sessionDesignId };
  }

  async function detail(
    scope: DesignScope,
    context: PluginHandlerContext,
    found: LibraryDetail,
  ): Promise<DesignSystemDetail> {
    const { designMd, previewSource, fingerprint } = found;
    return {
      system: await summary(scope, context, found.system),
      designMd,
      previewSource,
      fingerprint,
    };
  }

  async function personal(library: Library, id: string): Promise<LibraryDetail> {
    if (!UUID.test(id)) {
      fail("LYRE_DESIGN_SYSTEM_READ_ONLY", "Make your own copy before changing this system.");
    }
    return library.get(id);
  }

  /** A bundled preset's DESIGN.md, or null when the id belongs to the library. */
  async function presetDesignMd(id: string): Promise<{ name: string; designMd: string } | null> {
    if (UUID.test(id) || id.startsWith("builtin:")) return null;
    const { preset, file } = await presets.get("system", id);
    if (!file) fail("LYRE_DESIGN_SYSTEM_INVALID", "That preset has no DESIGN.md.");
    return { name: preset.name, designMd: file.content };
  }

  async function importDocument(
    library: Library,
    name: string,
    designMd: string,
    assets: { path: string; bytes: Buffer }[],
  ): Promise<LibraryDetail> {
    return inTemporaryDirectory(async (directory) => {
      for (const asset of assets) {
        const target = path.join(directory, ...asset.path.split("/"));
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, asset.bytes);
      }
      const file = path.join(directory, "DESIGN.md");
      await writeFile(file, designMd, "utf8");
      return library.importFile(file, name);
    });
  }

  /** Keeps the mirror design showing the system's current sample page. */
  async function mirror(
    scope: DesignScope,
    context: PluginHandlerContext,
    found: LibraryDetail,
  ): Promise<string | null> {
    const artifactId = linked(scope, found.system.sessionDesignId);
    if (!artifactId) return null;
    const { artifacts, revision } = await service.snapshot(scope, context);
    if (!artifacts.some((artifact) => artifact.id === artifactId)) return null;
    const current = await service.read(scope, context, artifactId);
    if (current.html !== found.previewSource) {
      await service.update(scope, context, {
        artifactId,
        html: found.previewSource,
        expectedRevision: revision,
      });
    }
    return artifactId;
  }

  async function check(
    library: Library,
    id: string,
  ): Promise<LibraryDetail & { renderChecked: boolean }> {
    const found = await library.syncPreview(id);
    const issues = core
      .validateDesignMd(found.designMd)
      .filter((finding) => finding.severity === "error")
      .map((finding) => `${finding.path}: ${finding.message}`);
    let renderChecked = false;
    let thumbnail: string | null = null;
    if (issues.length === 0 && render) {
      const request = (workspaceRoot: string): SystemRenderRequest => ({
        workspaceRoot,
        path: "App.jsx",
        viewport: { width: 1280, height: 960 },
        steps: found.system.builtin && found.system.sampleMode === "custom" ? [] : STEPS,
      });
      try {
        const report = found.system.builtin
          ? await inTemporaryDirectory(async (directory) => {
              await writeFile(path.join(directory, "App.jsx"), found.previewSource, "utf8");
              return render(request(directory));
            })
          : await render(request(found.system.workspacePath));
        if (report) {
          renderChecked = true;
          issues.push(...report.issues);
          if (!report.ok && report.issues.length === 0) issues.push("Preview verification failed");
          const shot = report.screenshot;
          if (issues.length === 0 && shot && shot.length <= MAX_THUMBNAIL) thumbnail = shot;
        }
      } catch (error) {
        issues.push(error instanceof Error ? error.message : String(error));
      }
    }
    // Without a renderer only the fixed template is known to run; a hand-edited page stays a draft.
    if (
      issues.length === 0 &&
      !renderChecked &&
      !found.system.builtin &&
      !TEMPLATE_STYLES.some(
        (style) => core.generateDesignSystemSample(found.designMd, style) === found.previewSource,
      )
    ) {
      issues.push("The edited sample page could not be rendered: Chrome or Edge is needed.");
    }
    const system = await library.recordValidation(id, found.fingerprint, issues, thumbnail);
    return { ...found, system, renderChecked };
  }

  return {
    async list(scope: DesignScope, context: PluginHandlerContext) {
      return run(scope, context, async (library) => {
        const systems: DesignSystemSummary[] = [];
        for (const system of await library.list()) {
          systems.push(await summary(scope, context, system));
        }
        return { systems };
      });
    },
    async read(scope: DesignScope, context: PluginHandlerContext, id: string) {
      return run(scope, context, async (library) => detail(scope, context, await library.get(id)));
    },
    async create(
      scope: DesignScope,
      context: PluginHandlerContext,
      input: { name: string; description?: string },
    ) {
      return run(scope, context, async (library) =>
        detail(
          scope,
          context,
          await library.create({ name: input.name, description: input.description }),
        ),
      );
    },
    async fork(scope: DesignScope, context: PluginHandlerContext, id: string, name?: string) {
      return run(scope, context, async (library) => {
        const preset = await presetDesignMd(id);
        const copy = preset
          ? await importDocument(library, name ?? `${preset.name} copy`, preset.designMd, [])
          : await library.fork(id, name);
        return detail(scope, context, copy);
      });
    },
    async write(
      scope: DesignScope,
      context: PluginHandlerContext,
      input: {
        id: string;
        file: "DESIGN.md" | "App.jsx";
        content: string;
        expectedFingerprint?: string;
      },
    ) {
      return run(scope, context, async (library) => {
        const current = await personal(library, input.id);
        if (input.expectedFingerprint && input.expectedFingerprint !== current.fingerprint) {
          fail("LYRE_DESIGN_REVISION_CONFLICT", "The system changed. Read it again.");
        }
        const target = path.join(current.system.workspacePath, input.file);
        if ((await lstat(target).catch(() => null))?.isSymbolicLink()) {
          fail("LYRE_DESIGN_SYSTEM_INVALID", "Links are not supported.");
        }
        await replaceFile(target, input.content);
        const next = await library.syncPreview(input.id);
        await mirror(scope, context, next);
        return detail(scope, context, next);
      });
    },
    async resetSample(
      scope: DesignScope,
      context: PluginHandlerContext,
      input: { id: string; expectedFingerprint: string },
    ) {
      return run(scope, context, async (library) => {
        const current = await personal(library, input.id);
        if (current.fingerprint !== input.expectedFingerprint) {
          fail("LYRE_DESIGN_REVISION_CONFLICT", "The system changed. Read it again.");
        }
        const next = await library.resetSample(input.id, input.expectedFingerprint);
        await mirror(scope, context, next);
        return detail(scope, context, next);
      });
    },
    async validate(scope: DesignScope, context: PluginHandlerContext, id: string) {
      return run(scope, context, async (library) => {
        const found = await check(library, id);
        await mirror(scope, context, found);
        return {
          ...(await detail(scope, context, found)),
          renderChecked: found.renderChecked,
        };
      });
    },
    async update(
      scope: DesignScope,
      context: PluginHandlerContext,
      input: { id: string; name: string; description: string },
    ) {
      return run(scope, context, async (library) => {
        await personal(library, input.id);
        const next = await library.update(input.id, {
          name: input.name,
          description: input.description,
        });
        const artifactId = linked(scope, next.system.sessionDesignId);
        const { artifacts, revision } = await service.snapshot(scope, context);
        if (artifactId && artifacts.some((artifact) => artifact.id === artifactId)) {
          await service.rename(scope, context, {
            artifactId,
            title: next.system.name.slice(0, DESIGN_MAX_TITLE),
            expectedRevision: revision,
          });
        }
        return detail(scope, context, next);
      });
    },
    async import(scope: DesignScope, context: PluginHandlerContext, input: ImportSystemInput) {
      return run(scope, context, async (library) => {
        let designMd = input.designMd;
        let assets = (input.assets ?? []).map((asset) => ({
          path: asset.path,
          bytes: Buffer.from(asset.content, "base64"),
        }));
        let name = input.name;
        if (input.artifactId) {
          const { artifact } = await service.read(scope, context, input.artifactId);
          const listed = await files.list(scope, context, artifact.id);
          if (!listed.some((file) => file.path === "DESIGN.md")) {
            fail("LYRE_DESIGN_FILE_NOT_FOUND", "This design has no DESIGN.md yet.");
          }
          assets = [];
          for (const file of listed) {
            const read = await files.read(scope, context, artifact.id, file.path);
            if (file.path === "DESIGN.md") designMd = read.content;
            else assets.push({ path: file.path, bytes: Buffer.from(read.content, read.encoding) });
          }
          name ??= `${artifact.title} system`;
        }
        if (designMd === undefined) {
          fail("LYRE_DESIGN_SYSTEM_INVALID", "Choose a design or a DESIGN.md file to import.");
        }
        const imported = await importDocument(
          library,
          (name ?? "Imported design system").slice(0, 160),
          designMd,
          assets,
        );
        return detail(scope, context, imported);
      });
    },
    async importWorkspace(scope: DesignScope, context: PluginHandlerContext) {
      return run(scope, context, async (library) => {
        const result = await library.importDirectory(await workspaceRoot(scope, context));
        if (result.status === "empty") {
          const { status, directoryName, summary } = result;
          return { status, directoryName, summary };
        }
        return { ...result, detail: await detail(scope, context, result.detail) };
      });
    },
    async apply(scope: DesignScope, context: PluginHandlerContext, id: string, artifactId: string) {
      return run(scope, context, async (library) => {
        const existing = await files.list(scope, context, artifactId);
        const taken = new Set(existing.map((file) => file.path.toLowerCase()));
        const preset = await presetDesignMd(id);
        const copies: { path: string; bytes: Buffer }[] = [];
        if (preset) {
          copies.push({ path: "DESIGN.md", bytes: Buffer.from(preset.designMd, "utf8") });
        } else {
          const checked = await check(library, id);
          if (checked.system.status !== "ready") {
            fail("LYRE_DESIGN_SYSTEM_NOT_READY", checked.system.issues.join("; "));
          }
          await inTemporaryDirectory(async (directory) => {
            await library.apply(id, directory);
            for (const file of await walk(directory)) {
              copies.push({ path: file, bytes: await readFile(path.join(directory, file)) });
            }
          });
        }
        // Check everything first, so a refused system never leaves a design half filled.
        for (const copy of copies) {
          if (taken.has(copy.path.toLowerCase())) {
            fail("LYRE_DESIGN_FILE_EXISTS", `This design already has ${copy.path}.`);
          }
          if (copy.bytes.byteLength > DESIGN_FILE_MAX_BYTES) {
            fail("LYRE_DESIGN_FILE_TOO_LARGE", `${copy.path} is larger than 10 MB.`);
          }
        }
        for (const copy of copies) {
          await files.write(
            scope,
            context,
            artifactId,
            copy.path,
            copy.bytes.toString("base64"),
            "base64",
          );
        }
        return { files: copies.map((copy) => copy.path) };
      });
    },
    async remove(scope: DesignScope, context: PluginHandlerContext, id: string) {
      return run(scope, context, async (library) => {
        const current = await personal(library, id);
        const artifactId = linked(scope, current.system.sessionDesignId);
        await library.remove(id);
        const { artifacts, revision } = await service.snapshot(scope, context);
        if (artifactId && artifacts.some((artifact) => artifact.id === artifactId)) {
          await service.remove(scope, context, { artifactId, expectedRevision: revision });
        }
        return { removed: true };
      });
    },
    async export(scope: DesignScope, context: PluginHandlerContext, id: string) {
      return run(scope, context, async (library) => ({
        filename: "DESIGN.md",
        content: (await library.get(id)).designMd,
      }));
    },
    async openEditor(scope: DesignScope, context: PluginHandlerContext, id: string) {
      return run(scope, context, async (library) => {
        const current = await personal(library, id);
        const mirrored = await mirror(scope, context, current);
        if (mirrored) return { artifactId: mirrored };
        const { revision } = await service.snapshot(scope, context);
        const state = await service.create(scope, context, {
          title: `${current.system.name} design system`.slice(0, DESIGN_MAX_TITLE),
          kind: "ui-kit",
          html: current.previewSource,
          expectedRevision: revision,
        });
        const artifactId = state.document!.artifact.id;
        await library.update(id, { sessionDesignId: link(scope, artifactId) });
        return { artifactId };
      });
    },
  };
}

export type DesignSystemService = ReturnType<typeof createDesignSystemService>;
