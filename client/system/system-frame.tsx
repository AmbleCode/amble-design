import { useState } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { t } from "../i18n";
import { THUMBNAIL_SANDBOX } from "../frames";
import { useDomFrame } from "../preview/use-dom-frame";
import { useStudio } from "../state/studio-context";
import { LAYOUT, RADIUS } from "../ui/tokens";

function Frame({
  html,
  title,
  width,
  height,
}: {
  html: string;
  title: string;
  width: number;
  height: number;
}) {
  const viewport = LAYOUT.thumbnailViewport;
  const scale = width / viewport.width;
  const attach = useDomFrame({
    sandbox: THUMBNAIL_SANDBOX,
    title,
    html,
    width: viewport.width,
    height: Math.ceil(height / scale),
    scale,
    interactive: false,
  });
  return (
    <View ref={attach} style={{ width, height, overflow: "hidden", backgroundColor: "#ffffff" }} />
  );
}

/**
 * A design system's own HTML (kit, preview page, sample) shown scaled to the panel width. The
 * frame has an empty sandbox, so none of the page's script runs and it takes no pointer input.
 */
export function SystemFrame({
  html,
  title,
  loading,
  failed,
  aspect = 0.7,
}: {
  html: string | undefined;
  title: string;
  loading?: boolean;
  failed?: boolean;
  /** Height as a fraction of the width. */
  aspect?: number;
}) {
  const { platform, styles, theme } = useStudio();
  const [width, setWidth] = useState(0);
  const onLayout = (event: LayoutChangeEvent) =>
    setWidth(Math.floor(event.nativeEvent.layout.width));
  const height = Math.max(80, Math.round(width * aspect));
  const showFrame = platform === "web" && Boolean(html) && width > 0;
  return (
    <View
      onLayout={onLayout}
      accessibilityLabel={title}
      style={{
        width: "100%",
        height: width > 0 ? height : 120,
        overflow: "hidden",
        borderRadius: RADIUS.sm,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface2,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {showFrame ? (
        <Frame html={html!} title={title} width={width} height={height} />
      ) : (
        <Text
          style={[failed ? styles.danger : styles.caption, { padding: 8, textAlign: "center" }]}
        >
          {platform !== "web"
            ? t("system.framesUnavailable")
            : failed
              ? t("system.loadFailed")
              : loading
                ? t("system.loadingFile")
                : ""}
        </Text>
      )}
    </View>
  );
}
