import { t } from "../i18n";
import { useStudio, type StudioApi } from "../state/studio-context";
import { Button } from "../ui/controls";
import type { ToolbarAction } from "../toolbar/registry";
import { previewBridge } from "./bridge";
import { useBridgeSnapshot } from "./use-bridge";

/** Turn comment mode on or off. Turning it on opens the Comments panel, which receives the picks. */
function toggle(studio: StudioApi, on: boolean): void {
  if (on) {
    previewBridge.setMode("off");
    return;
  }
  studio.session.setSidePanel("comments");
  previewBridge.setMode("comment");
}

function CommentModeToggle() {
  const studio = useStudio();
  const bridge = useBridgeSnapshot();
  const on = bridge.mode === "comment";
  return (
    <Button
      label={t("comments.toolbar")}
      variant="toolbar"
      glyph="✎"
      pressed={on}
      disabled={!bridge.connected}
      onPress={() => toggle(studio, on)}
    />
  );
}

export const commentModeAction: ToolbarAction = {
  id: "comment-mode",
  slot: "center",
  order: 30,
  Component: CommentModeToggle,
  visible: (studio) =>
    studio.platform === "web" &&
    studio.session.state.active.kind === "design" &&
    studio.session.state.mode === "preview",
  overflow: (studio) => {
    const on = previewBridge.getSnapshot().mode === "comment";
    return [
      {
        id: "comment-mode",
        label: t("comments.toolbar"),
        selected: on,
        disabled: !previewBridge.getSnapshot().connected,
        onPress: () => toggle(studio, on),
      },
    ];
  },
};
