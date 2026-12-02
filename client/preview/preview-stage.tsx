import { useState } from "react";
import { ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import { t } from "../i18n";
import { useUi } from "../ui/ui-context";
import { PreviewFrame } from "./preview-frame";
import { frameMetrics, viewportDefinition, type Zoom, type ViewportId } from "./viewport";

/**
 * The stage: measures itself, then sizes the preview frame for the chosen viewport and zoom.
 * Desktop always fills the stage; device viewports are centered and scroll when zoomed past it.
 */
export function PreviewStage({
  html,
  title,
  viewport,
  zoom,
}: {
  html: string;
  title: string;
  viewport: ViewportId;
  zoom: Zoom;
}) {
  const { styles, platform } = useUi();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((previous) =>
      Math.abs(previous.width - width) < 1 && Math.abs(previous.height - height) < 1
        ? previous
        : { width, height },
    );
  };

  if (platform !== "web") {
    return (
      <View style={[styles.section, { margin: 12 }]}>
        <Text style={styles.notice}>{t("preview.unavailable")}</Text>
      </View>
    );
  }

  const definition = viewportDefinition(viewport);
  const metrics = frameMetrics(definition, zoom, size);
  const measured = size.width > 0 && size.height > 0;
  const device = definition.width !== null;

  return (
    <View
      style={[
        styles.desk,
        styles.deskGrid,
        { flex: 1, minHeight: 0, minWidth: 0, padding: device ? 8 : 0 },
      ]}
    >
      <View onLayout={onLayout} style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
        {!measured ? null : device ? (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{
              flexGrow: 1,
              alignItems: "center",
              justifyContent: "center",
              padding: 24,
            }}
          >
            <ScrollView
              horizontal
              style={{ flexGrow: 0 }}
              contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
            >
              <PreviewFrame html={html} title={title} metrics={metrics} rounded />
            </ScrollView>
          </ScrollView>
        ) : (
          // Absolute, so the frame (sized from the measured stage) cannot hold the stage open when
          // a side panel appears and the stage should shrink.
          <View style={styles.stageFill}>
            <PreviewFrame html={html} title={title} metrics={metrics} rounded={false} />
          </View>
        )}
      </View>
    </View>
  );
}
