import type { PluginClientContext, PluginSidebarItemProps } from "@amble/plugin/client";
import { SidebarRow } from "@amble/plugin/client/ui";
import { DesignScreen } from "./client/design-screen";
import { AmbleDesignPanel } from "./client/panel";
import { designAttachments } from "./shared/attachments";

function DesignSidebarItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
  return (
    <SidebarRow
      icon="PenTool"
      label="Design"
      active={currentScreen?.screenId === "studio"}
      onPress={() => openScreen({ screenId: "studio" })}
    />
  );
}

export default function contribute(client: PluginClientContext) {
  client.addScreen({ id: "studio", title: "Design", Component: DesignScreen });
  client.addSidebarHeaderItem({
    id: "design",
    title: "Design",
    Component: DesignSidebarItem,
  });
  client.addWorkspacePanel({
    id: "amble-design",
    title: "Amble Design",
    icon: "PenTool",
    context: "workspace",
    locations: ["workspace", "explorer"],
    Component: AmbleDesignPanel,
  });
  client.addCommandCenterItem({
    id: "open-amble-design",
    title: "Open Amble Design",
    keywords: ["design", "mockup", "prototype", "slides", "poster", "landing page"],
    icon: "PenTool",
    context: "workspace",
    onSelect({ openPanel }) {
      openPanel("amble-design");
    },
  });
  // Attach a design to an Amble agent message from the composer; Copy agent brief stays as a fallback.
  client.addAttachmentSource(designAttachments);
  return () => {};
}
