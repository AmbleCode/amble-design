/**
 * The Design interface: Open CoDesign's screens in Amble's look, answered by Amble Design's own
 * operations. Amble's tools that upstream has no screen for open over it.
 */
import { useRpc } from "@amble/plugin/client";
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { t } from "../i18n";
import { SPACE } from "../ui/tokens";
import { HandoffProvider, useChatHandoff } from "../chat/handoff";
import { DesignStudio, type DesignStudioProps } from "../studio/studio";
import { loadBundle, type AmbleBridge, type CodesignBundle } from "./bundle";
import {
  createDesignArtifact,
  deleteDesignArtifact,
  listDesignArtifacts,
  readDesignArtifact,
  renameDesignArtifact,
  updateDesignArtifact,
  addDesignComment,
  deleteDesignComment,
  duplicateDesignArtifact,
  getDesignPreset,
  listDesignComments,
  listDesignPresets,
  resolveDesignComment,
  updateDesignComment,
  listDesignFiles,
  readDesignFile,
  writeDesignFile,
  getDesignPreview,
  setDesignPreview,
  detectDesignPreview,
  seedDesignDemo,
  previewDesignFile,
  designSourceEdit,
  listDesignSystems,
  readDesignSystem,
  createDesignSystem,
  forkDesignSystem,
  validateDesignSystem,
  updateDesignSystem,
  importDesignSystem,
  importWorkspaceDesignSystem,
  applyDesignSystem,
  removeDesignSystem,
  exportDesignSystem,
  openDesignSystemEditor,
  resetDesignSystemSample,
  readDesignMemory,
  writeDesignMemory,
  listDesignQuestions,
  answerDesignQuestion,
  recordDesignDiagnostic,
  listDesignDiagnostics,
  saveDesignToProject,
  loadDesignFromProject,
  linkProjectDesignSystem,
  unlinkProjectDesignSystem,
} from "../../shared/actions";
import {
  exportDesign,
  exportDesignDocument,
  exportDesignPptx,
  getExportCapabilities,
} from "../../shared/actions/stream-d";
import { designTemplate } from "../../shared/templates";
import { availableExportFormats } from "../export/registry";
import { downloadBytes, exportBrowser } from "../export/browser";
import { decodeBase64 } from "../../shared/bytes";
import { createSeam } from "./seam";
import { ambleVariables, isDarkTheme } from "./theme";
import type { DesignRpc } from "./types";

const POLL_MS = 2000;

interface BrowserGlobals {
  navigator?: { language?: string };
  open(url: string, target: string, features: string): void;
}

const browser = () => globalThis as unknown as BrowserGlobals;

/** The slice of the browser's file input that reading picked files needs. */
interface FileInput {
  type: string;
  multiple: boolean;
  accept: string;
  files: ArrayLike<{ name: string }> | null;
  addEventListener(type: "cancel" | "change", listener: () => void): void;
  click(): void;
}

interface PickerBrowser {
  document: { createElement(tag: "input"): FileInput };
  FileReader: new () => {
    result: unknown;
    error: unknown;
    addEventListener(type: "error" | "load", listener: () => void): void;
    readAsDataURL(file: unknown): void;
  };
}

function pickFiles(kind?: "any"): Promise<{ name: string; dataBase64: string }[]> {
  const page = globalThis as unknown as PickerBrowser;
  return new Promise((resolve) => {
    const input = page.document.createElement("input");
    input.type = "file";
    input.multiple = true;
    // Attachments may be anything; a design system is a document with its images and fonts.
    input.accept =
      kind === "any" ? "" : ".md,.markdown,.css,.svg,.png,.jpg,.jpeg,.gif,.webp,.woff,.woff2,.ttf,.otf";
    input.addEventListener("cancel", () => resolve([]));
    input.addEventListener("change", () => {
      const read = (file: { name: string }) =>
        new Promise<{ name: string; dataBase64: string }>((done, fail) => {
          const reader = new page.FileReader();
          reader.addEventListener("error", () => fail(reader.error));
          reader.addEventListener("load", () =>
            done({ name: file.name, dataBase64: String(reader.result).split(",")[1] ?? "" }),
          );
          reader.readAsDataURL(file);
        });
      void Promise.all(Array.from(input.files ?? [], read)).then(resolve, () => resolve([]));
    });
    input.click();
  });
}

function saveText(filename: string, content: string): void {
  const page = exportBrowser();
  if (page) downloadBytes(page, content, "text/markdown", filename);
}

function useDesignRpc(): DesignRpc {
  const calls = {
    list_design_artifacts: useRpc(listDesignArtifacts),
    read_design_artifact: useRpc(readDesignArtifact),
    create_design_artifact: useRpc(createDesignArtifact),
    update_design_artifact: useRpc(updateDesignArtifact),
    rename_design_artifact: useRpc(renameDesignArtifact),
    delete_design_artifact: useRpc(deleteDesignArtifact),
    duplicate_design_artifact: useRpc(duplicateDesignArtifact),
    list_design_comments: useRpc(listDesignComments),
    add_design_comment: useRpc(addDesignComment),
    update_design_comment: useRpc(updateDesignComment),
    resolve_design_comment: useRpc(resolveDesignComment),
    delete_design_comment: useRpc(deleteDesignComment),
    list_design_presets: useRpc(listDesignPresets),
    get_design_preset: useRpc(getDesignPreset),
    list_design_files: useRpc(listDesignFiles),
    read_design_file: useRpc(readDesignFile),
    write_design_file: useRpc(writeDesignFile),
    get_design_preview: useRpc(getDesignPreview),
    set_design_preview: useRpc(setDesignPreview),
    detect_design_preview: useRpc(detectDesignPreview),
    seed_design_demo: useRpc(seedDesignDemo),
    preview_design_file: useRpc(previewDesignFile),
    design_source_edit: useRpc(designSourceEdit),
    list_design_systems: useRpc(listDesignSystems),
    read_design_system: useRpc(readDesignSystem),
    create_design_system: useRpc(createDesignSystem),
    fork_design_system: useRpc(forkDesignSystem),
    validate_design_system: useRpc(validateDesignSystem),
    update_design_system: useRpc(updateDesignSystem),
    import_design_system: useRpc(importDesignSystem),
    import_workspace_design_system: useRpc(importWorkspaceDesignSystem),
    apply_design_system: useRpc(applyDesignSystem),
    delete_design_system: useRpc(removeDesignSystem),
    export_design_system: useRpc(exportDesignSystem),
    open_design_system_editor: useRpc(openDesignSystemEditor),
    reset_design_system_sample: useRpc(resetDesignSystemSample),
    read_design_memory: useRpc(readDesignMemory),
    write_design_memory: useRpc(writeDesignMemory),
    list_design_questions: useRpc(listDesignQuestions),
    answer_design_question: useRpc(answerDesignQuestion),
    record_design_diagnostic: useRpc(recordDesignDiagnostic),
    list_design_diagnostics: useRpc(listDesignDiagnostics),
    save_design_to_project: useRpc(saveDesignToProject),
    load_design_from_project: useRpc(loadDesignFromProject),
    link_project_design_system: useRpc(linkProjectDesignSystem),
    unlink_project_design_system: useRpc(unlinkProjectDesignSystem),
  } as Record<string, (input: never) => Promise<unknown>>;
  const ref = useRef(calls);
  ref.current = calls;
  return useMemo(
    () => (operation, input) => {
      const call = ref.current[operation];
      if (!call) return Promise.reject(new Error(`Unknown design operation ${operation}`));
      return call(input as never);
    },
    [],
  );
}

/** The interface's toast reads "Exported to <path>", followed by the warnings. */
function exportNotice(path: string, warnings?: string[]) {
  return { path, ...(warnings?.length ? { exportWarnings: warnings } : {}) };
}

function useExport(projectId: string, workspaceId: string, rpc: DesignRpc) {
  const capabilities = useRpc(getExportCapabilities);
  const render = useRpc(exportDesign);
  const renderPptx = useRpc(exportDesignPptx);
  const build = useRpc(exportDesignDocument);
  const ref = useRef({ capabilities, render, renderPptx, build });
  ref.current = { capabilities, render, renderPptx, build };
  return useMemo(
    () => async (format: string, artifactId: string, html: string) => {
      const scope = { projectId, workspaceId };
      const found = await ref.current.capabilities(scope);
      if (format === "pptx-editable") {
        const result = (await ref.current.renderPptx({
          ...scope,
          artifactId,
          editable: true,
        } as never)) as {
          base64: string;
          mediaType: string;
          fileName: string;
          warnings?: string[];
        };
        const target = exportBrowser();
        const bytes = decodeBase64(result.base64);
        if (!target || !bytes) throw new Error("The presentation could not be saved here.");
        downloadBytes(target, bytes, result.mediaType, result.fileName);
        return exportNotice(result.fileName, result.warnings);
      }
      const wanted = format === "pdf" && found.render ? "pdf-file" : format;
      const chosen = availableExportFormats("web", found).find((item) => item.id === wanted);
      if (!chosen) throw new Error(`${format} export is not available here.`);
      const { artifact } = (await rpc("read_design_artifact", { ...scope, artifactId })) as {
        artifact: never;
      };
      const saved = await chosen.run({
        artifact,
        scope,
        html,
        platform: "web",
        notify: () => {},
        renderBrowser: found.browser,
        renderOnServer: (output) =>
          ref.current.render({ ...scope, artifactId, format: output } as never) as never,
        renderPptxOnServer: () =>
          ref.current.renderPptx({ ...scope, artifactId } as never) as never,
        buildDocument: (output) => {
          const request = { ...scope, artifactId, format: output, source: html };
          return ref.current.build(request as never) as never;
        },
      });
      return saved ? exportNotice(saved.fileName, saved.warnings) : undefined;
    },
    [projectId, workspaceId, rpc],
  );
}

/** The revision the agent must read before saving, and where the design lives. */
function requestText(
  scope: { projectId: string; workspaceId: string },
  artifactId: string | null,
  request: string,
  systemId?: string,
): string {
  return [
    request || "Help me revise this Amble Design artifact. Ask what I want changed.",
    "",
    `Amble Design scope: projectId ${scope.projectId}, workspaceId ${scope.workspaceId}.`,
    ...(systemId
      ? [
          `This design shows the design system ${systemId}. Change it with read_design_system and write_design_system_file, not update_design_artifact, then run validate_design_system.`,
        ]
      : []),
    artifactId
      ? `Check list_design_files for input files kept with it (briefs, data, DESIGN.md). Read artifactId ${artifactId} with read_design_artifact. Get expectedRevision from list_design_artifacts before saving requested edits with update_design_artifact.`
      : "Use the Amble Design tools in this workspace to create a design.",
  ].join("\n");
}

interface Tools {
  designId: string | null;
  create: boolean;
}

interface Loaded extends CodesignBundle {
  poll(): Promise<boolean>;
}

export function DesignApp(props: DesignStudioProps) {
  const { theme, projectId, workspaceId, workspaceName, host } = props;
  const rpc = useDesignRpc();
  const exportDesignFile = useExport(projectId, workspaceId, rpc);
  const handoff = useChatHandoff(host.id, workspaceId);
  // The bridge outlives renders, so it reads the latest chat through a ref.
  const handoffRef = useRef(handoff);
  handoffRef.current = handoff;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tools, setTools] = useState<Tools | null>(null);
  const reload = useRef<(artifactId: string | null) => void>(() => {});

  useEffect(() => {
    const seam = createSeam({
      scope: { projectId, workspaceId },
      workspaceName,
      rpc,
      starterHtml: designTemplate("blank").html,
      language: browser().navigator?.language ?? "en",
      exportDesign: exportDesignFile,
      openExternal: (url) => browser().open(url, "_blank", "noopener,noreferrer"),
      pickFiles,
      saveText,
    });
    const bridge: AmbleBridge = {
      api: seam.api,
      assets: seam.assets,
      assetUrl: seam.assetUrl,
      sendRequest: (artifactId, request) =>
        handoffRef.current(
          requestText(
            { projectId, workspaceId },
            artifactId,
            request,
            artifactId ? seam.systemFor(artifactId) : undefined,
          ),
        ),
      openTools: (designId, create) => setTools({ designId, create }),
      ready: (next) => {
        reload.current = next;
      },
    };
    try {
      // Evaluated here, not at import: upstream reads its bridge as it starts.
      const bundle = loadBundle(bridge);
      if (!bundle) {
        setError(t("app.notBuilt"));
        return;
      }
      setLoaded({ ...bundle, poll: seam.poll });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
    const poll = () =>
      void seam
        .poll()
        .then((changed) => {
          if (changed) reload.current(null);
        })
        .catch(() => {});
    const timer = setInterval(poll, POLL_MS);
    poll();
    return () => clearInterval(timer);
  }, [projectId, workspaceId, workspaceName, rpc, exportDesignFile]);

  const closeTools = useCallback(
    (designId: string | null) => {
      setTools(null);
      void loaded?.poll().catch(() => {});
      reload.current(designId);
    },
    [loaded],
  );

  if (error) {
    return (
      <View style={{ flex: 1, padding: SPACE.lg, backgroundColor: theme.colors.surface0 }}>
        <Text style={{ color: theme.colors.foregroundMuted }}>{error}</Text>
      </View>
    );
  }
  if (!loaded) return <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }} />;
  return (
    <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
      {/* Kept mounted under the tools, so returning does not lose the place. */}
      {createElement(
        "div",
        {
          className: isDarkTheme(theme) ? "codesign-root dark" : "codesign-root",
          style: {
            ...ambleVariables(theme),
            position: "relative",
            flex: 1,
            minHeight: 0,
            minWidth: 0,
            container: "amble-design / inline-size",
            overflow: "hidden",
            display: tools ? "none" : "flex",
            flexDirection: "column",
          },
        },
        createElement("style", null, loaded.styles),
        createElement(loaded.CodesignApp),
      )}
      {tools ? (
        <HandoffProvider value={handoff}>
          <DesignStudio
            {...props}
            designId={tools.designId}
            startCreate={tools.create}
            onClose={closeTools}
          />
        </HandoffProvider>
      ) : null}
    </View>
  );
}
