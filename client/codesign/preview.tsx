/**
 * The opt-in preview of Open CoDesign's interface in Amble's look, mounted inside the native tab. Web and
 * desktop only; today's studio stays the default until this one has been reviewed.
 */
import type { PluginTheme } from "@amble/plugin";
import { usePaseo, useRpc } from "@amble/plugin/client";
import {
  createElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { Pressable, Text, View } from "react-native";
import { t } from "../i18n";
import { CONTROL, FONT, RADIUS, SPACE } from "../ui/tokens";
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
import type { AgentBridge, ChatEntry, DesignRpc } from "./types";

const POLL_MS = 2000;
/** Off until the owner turns it on; the choice stays on this computer. */
const PREVIEW_KEY = "amble-design:codesign-preview";

interface BrowserGlobals {
  codesign?: unknown;
  codesignAmble?: AgentBridge;
  navigator?: { language?: string };
  open(url: string, target: string, features: string): void;
  localStorage?: { getItem(k: string): string | null; setItem(k: string, v: string): void };
}

const browser = () => globalThis as unknown as BrowserGlobals;

interface CodesignBundle {
  CodesignApp: ComponentType;
  styles: string;
}

let factory: (() => CodesignBundle) | null | undefined;
let loadedBundle: CodesignBundle | undefined;

/**
 * The bundle is generated locally by tools/codesign-ui/build.mjs and never committed, so a clean or
 * release build has none and offers no preview. Requiring it evaluates no DOM code.
 */
function bundleFactory(): (() => CodesignBundle) | null {
  if (factory === undefined) {
    try {
      factory = (require("./generated/ui.cjs") as { load: () => CodesignBundle }).load;
    } catch {
      factory = null;
    }
  }
  return factory;
}

/**
 * The studio, with a switch to the preview where one can run: a locally built bundle, on web or
 * desktop, in a wide layout.
 */
export function PreviewSwitch(props: {
  eligible: boolean;
  theme: PluginTheme;
  projectId: string;
  workspaceId: string;
  workspaceName: string;
  children: ReactNode;
}) {
  const { eligible, children, ...target } = props;
  const [on, setOn] = useState(() => browser().localStorage?.getItem(PREVIEW_KEY) === "on");
  if (!eligible || bundleFactory() === null) return children;
  const toggle = () => {
    browser().localStorage?.setItem(PREVIEW_KEY, on ? "off" : "on");
    setOn(!on);
  };
  return (
    <>
      <SwitchRow
        theme={target.theme}
        label={t(on ? "screen.preview.off" : "screen.preview.on")}
        onPress={toggle}
      />
      {on ? <CodesignPreview {...target} /> : children}
    </>
  );
}
/** Sits above the studio, outside its UI context, so it styles itself from the theme. */
function SwitchRow(props: { theme: PluginTheme; label: string; onPress(): void }) {
  const { theme, label, onPress } = props;
  const styles = useMemo(
    () =>
      ({
        row: { alignItems: "flex-end", padding: SPACE.xs, backgroundColor: theme.colors.surface0 },
        button: {
          minHeight: CONTROL.sm,
          justifyContent: "center",
          paddingHorizontal: SPACE.md,
          borderRadius: RADIUS.pill,
          borderWidth: 1,
          borderColor: theme.colors.border,
        },
        text: { color: theme.colors.foreground, fontSize: FONT.label },
      }) as const,
    [theme],
  );
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={styles.button}
      >
        <Text style={styles.text}>{label}</Text>
      </Pressable>
    </View>
  );
}

const TIMELINE_LIMIT = 200;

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

interface TimelineItem {
  type: string;
  text?: string;
  name?: string;
  status?: string;
  message?: string;
}

function chatEntry(item: TimelineItem, key: string): ChatEntry | null {
  if (item.type === "user_message") return { key, role: "user", text: item.text ?? "" };
  if (item.type === "assistant_message") return { key, role: "assistant", text: item.text ?? "" };
  if (item.type === "tool_call") {
    return { key, role: "tool", text: item.name ?? "tool", status: item.status };
  }
  if (item.type === "error") return { key, role: "error", text: item.message ?? "" };
  return null;
}

function useAgentBridge(workspaceId: string): AgentBridge {
  const paseo = usePaseo();
  const ref = useRef(paseo);
  ref.current = paseo;
  return useMemo<AgentBridge>(() => {
    const handle = (id: string) => ref.current.agents.ref(id);
    return {
      async list() {
        const { entries } = await ref.current.agents.list();
        return entries
          .map((entry) => entry.agent)
          .filter((agent) => agent.workspaceId === workspaceId && !agent.archivedAt)
          .map((agent) => ({
            id: agent.id,
            title: agent.title ?? "Untitled agent",
            status: agent.status,
          }));
      },
      async read(agentId) {
        const agent = handle(agentId);
        const page = await agent.timeline.refetch({ direction: "tail", limit: TIMELINE_LIMIT });
        await agent.refresh();
        return {
          entries: page.entries.flatMap((entry) => {
            const row = chatEntry(entry.item as TimelineItem, `${entry.seqStart}`);
            return row ? [row] : [];
          }),
          permissions: (agent.pendingPermissions ?? []).map((permission) => ({
            id: permission.id,
            title: permission.title ?? permission.name,
            description: permission.description ?? "",
          })),
          running: agent.status === "running",
        };
      },
      subscribe(agentId, onChange) {
        let timer: ReturnType<typeof setTimeout> | null = null;
        const subscription = handle(agentId).timeline.subscribe(() => {
          // A streaming reply arrives as many events; one read covers a burst of them.
          timer ??= setTimeout(() => {
            timer = null;
            onChange();
          }, 300);
        });
        return () => {
          if (timer) clearTimeout(timer);
          subscription();
        };
      },
      send: (agentId, text) => handle(agentId).send(text),
      stop: (agentId) => handle(agentId).stop(),
      respond: (agentId, requestId, allow) =>
        handle(agentId).respondToPermission({
          requestId,
          response: { behavior: allow ? "allow" : "deny" },
        }),
    };
  }, [workspaceId]);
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

function CodesignPreview(props: {
  theme: PluginTheme;
  projectId: string;
  workspaceId: string;
  workspaceName: string;
}) {
  const { theme, projectId, workspaceId, workspaceName } = props;
  const rpc = useDesignRpc();
  const agents = useAgentBridge(workspaceId);
  const exportDesignFile = useExport(projectId, workspaceId, rpc);
  const [loaded, setLoaded] = useState<{ App: ComponentType; styles: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    const target = browser();
    target.codesign = seam.api;
    target.codesignAmble = agents;
    try {
      // Evaluated here, not at import: upstream reads window.codesign as it starts.
      const load = bundleFactory();
      if (!load) return;
      const bundle = (loadedBundle ??= load());
      setLoaded({ App: bundle.CodesignApp, styles: bundle.styles });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
    const timer = setInterval(() => void seam.poll().catch(() => {}), POLL_MS);
    void seam.poll().catch(() => {});
    return () => {
      clearInterval(timer);
      delete target.codesign;
      delete target.codesignAmble;
    };
  }, [projectId, workspaceId, workspaceName, rpc, agents, exportDesignFile]);

  if (error) return <Text>{error}</Text>;
  if (!loaded) return <View />;
  return createElement(
    "div",
    {
      className: isDarkTheme(theme) ? "codesign-root dark" : "codesign-root",
      style: {
        ...ambleVariables(theme),
        position: "relative",
        flex: 1,
        minHeight: 0,
        height: "100%",
        overflow: "hidden",
      },
    },
    createElement("style", null, loaded.styles),
    createElement(loaded.App),
  );
}
