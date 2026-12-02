import { useState } from "react";
import { ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import { PREVIEW_SANDBOX } from "../frames";
import { t } from "../i18n";
import { useUi } from "../ui/ui-context";
import {
  BREAKPOINT_CAPTION,
  BREAKPOINT_GAP,
  BREAKPOINT_PADDING,
  breakpointLayout,
} from "./breakpoints";
import { useDomFrame } from "./use-dom-frame";

/** One page in a row of pages: a design at a layout size, with a caption above it. */
export interface StageColumn {
  key: string;
  label: string;
  /** Accessible name of the frame. */
  title: string;
  html: string;
  /** Layout size of the page before scaling. */
  width: number;
  height: number;
}

function ColumnFrame({ column, scale }: { column: StageColumn; scale: number }) {
  const { styles } = useUi();
  const attach = useDomFrame({
    sandbox: PREVIEW_SANDBOX,
    title: column.title,
    html: column.html,
    width: column.width,
    height: column.height,
    scale,
    interactive: true,
    // Comment and edit picks belong to the single preview, not to these side-by-side columns.
    bridge: false,
  });
  return (
    <View
      accessibilityLabel={column.title}
      ref={attach}
      style={[
        styles.canvasSheet,
        {
          position: "relative",
          width: Math.round(column.width * scale),
          height: Math.round(column.height * scale),
          overflow: "hidden",
          backgroundColor: "#ffffff",
        },
      ]}
    />
  );
}

/**
 * Pages side by side at one shared scale, each a real frame running its own script, so media
 * queries resolve against that column's width. Used by the breakpoints view and the variants
 * comparison.
 */
export function ColumnsStage({
  columns,
  label,
}: {
  columns: readonly StageColumn[];
  /** Accessible name of the whole row. */
  label: string;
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
        <Text style={styles.notice}>{t("columns.unavailable")}</Text>
      </View>
    );
  }
  const layout = breakpointLayout(size, columns);
  const measured = size.width > 0 && size.height > 0;
  return (
    <View
      onLayout={onLayout}
      style={[styles.desk, styles.deskGrid, { flex: 1, minHeight: 0, minWidth: 0 }]}
    >
      {!measured ? null : (
        <ScrollView horizontal style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
          <View
            accessibilityLabel={label}
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              justifyContent: layout.scrolls ? "flex-start" : "center",
              gap: BREAKPOINT_GAP,
              padding: BREAKPOINT_PADDING,
              minWidth: size.width,
            }}
          >
            {layout.placements.map((placement) => (
              <View key={placement.key} style={{ gap: 8 }}>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.caption,
                    { height: BREAKPOINT_CAPTION - 8, maxWidth: placement.outerWidth },
                  ]}
                >
                  {placement.label}
                </Text>
                <ColumnFrame column={placement} scale={layout.scale} />
              </View>
            ))}
          </View>
        </ScrollView>
      )}
    </View>
  );
}
