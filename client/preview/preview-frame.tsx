import { View } from "react-native";
import { useUi } from "../ui/ui-context";
import { PREVIEW_SANDBOX } from "../frames";
import { useDomFrame } from "./use-dom-frame";
import type { FrameMetrics } from "./viewport";

/** The interactive preview: the design runs its own script in an opaque-origin sandbox. */
export function PreviewFrame({
  html,
  title,
  metrics,
  rounded,
}: {
  html: string;
  title: string;
  metrics: FrameMetrics;
  rounded: boolean;
}) {
  const { styles } = useUi();
  const attach = useDomFrame({
    sandbox: PREVIEW_SANDBOX,
    title,
    html,
    width: metrics.innerWidth,
    height: metrics.innerHeight,
    scale: metrics.scale,
    interactive: true,
  });
  return (
    <View
      accessibilityLabel={`${title} preview`}
      ref={attach}
      style={[
        rounded ? styles.canvasSheet : null,
        {
          position: "relative",
          width: metrics.outerWidth,
          height: metrics.outerHeight,
          overflow: "hidden",
          backgroundColor: "#ffffff",
        },
      ]}
    />
  );
}
