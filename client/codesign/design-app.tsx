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
} from "../../shared/actions";
import {
  exportDesign,
  exportDesignPptx,
  getExportCapabilities,
} from "../../shared/actions/stream-d";
import { designTemplate } from "../../shared/templates";
import { availableExportFormats } from "../export/registry";
import { createSeam } from "./seam";
import { ambleVariables, isDarkTheme } from "./theme";
import type { DesignRpc } from "./types";

const POLL_MS = 2000;

interface BrowserGlobals {
  navigator?: { language?: string };
  open(url: string, target: string, features: string): void;
}

const browser = () => globalThis as unknown as BrowserGlobals;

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

function useExport(projectId: string, workspaceId: string, rpc: DesignRpc) {
  const capabilities = useRpc(getExportCapabilities);
  const render = useRpc(exportDesign);
  const renderPptx = useRpc(exportDesignPptx);
  const ref = useRef({ capabilities, render, renderPptx });
  ref.current = { capabilities, render, renderPptx };
  return useMemo(
    () => async (format: string, artifactId: string, html: string) => {
      const scope = { projectId, workspaceId };
      const found = await ref.current.capabilities(scope);
      const wanted = format === "pdf" && found.render ? "pdf-file" : format;
      const chosen = availableExportFormats("web", found).find((item) => item.id === wanted);
      if (!chosen) throw new Error(`${format} export is not available here.`);
      const { artifact } = (await rpc("read_design_artifact", { ...scope, artifactId })) as {
        artifact: never;
      };
      await chosen.run({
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
      });
    },
    [projectId, workspaceId, rpc],
  );
}

/** The revision the agent must read before saving, and where the design lives. */
function requestText(
  scope: { projectId: string; workspaceId: string },
  artifactId: string | null,
  request: string,
): string {
  return [
    request || "Help me revise this Amble Design artifact. Ask what I want changed.",
    "",
    `Amble Design scope: projectId ${scope.projectId}, workspaceId ${scope.workspaceId}.`,
    artifactId
      ? `Read artifactId ${artifactId} with read_design_artifact. Get expectedRevision from list_design_artifacts before saving requested edits with update_design_artifact.`
      : "Use the Amble Design tools in this workspace to create a design.",
  ].join("\n");
}

interface Tools {
  designId: string | null;
  create: boolean;
}

interface Loaded extends CodesignBundle {
  poll(): Promise<void>;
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
    });
    const bridge: AmbleBridge = {
      api: seam.api,
      sendRequest: (artifactId, request) =>
        handoffRef.current(requestText({ projectId, workspaceId }, artifactId, request)),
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
    const timer = setInterval(() => void seam.poll().catch(() => {}), POLL_MS);
    void seam.poll().catch(() => {});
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
