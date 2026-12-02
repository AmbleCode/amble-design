import { useWorkspace, type PluginWorkspacePanelProps } from "@amble/plugin/client";
import { Text, View } from "react-native";
import { t } from "./i18n";
import { DesignStudio } from "./studio/studio";

export { DesignStudio, type DesignStudioProps } from "./studio/studio";

// The studio only reads the workspace and host chrome; the panel params and tab
// handles a host supplies are not used, and tests render the panel directly.
type AmbleDesignPanelProps = Omit<PluginWorkspacePanelProps, "params" | "revision" | "tab">;

/** Workspace panel: resolves the workspace's project, then hosts the studio. */
export function AmbleDesignPanel(props: AmbleDesignPanelProps) {
  const workspace = useWorkspace(props.workspaceId, (item) => ({
    projectId: item.projectId,
    name: item.name,
    archivingAt: item.archivingAt,
  }));
  if (!workspace || workspace.archivingAt) {
    return (
      <View style={{ flex: 1, padding: 16, backgroundColor: props.theme.colors.surface0 }}>
        <Text style={{ color: props.theme.colors.foregroundMuted }}>
          {t("panel.selectWorkspace")}
        </Text>
      </View>
    );
  }
  const key = JSON.stringify([props.host.id, workspace.projectId, props.workspaceId]);
  return (
    <DesignStudio
      key={key}
      {...props}
      projectId={workspace.projectId}
      workspaceName={workspace.name ?? t("panel.workspaceFallback")}
    />
  );
}
