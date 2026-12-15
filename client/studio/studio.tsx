import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { CreateModal } from "../create/create-modal";
import { MetaFooter } from "../inspector/meta-footer";
import { t } from "../i18n";
import { dockMode } from "../panels/dock-layout";
import { SidePanelHost } from "../panels/side-panel";
import {
  StudioContext,
  uiValue,
  useStudio,
  useStudioValue,
  type DesignStudioProps,
} from "../state/studio-context";
import { StudioToolbar } from "../toolbar/toolbar";
import { Button } from "../ui/controls";
import {
  COMPACT_STUDIO_WIDTH,
  SHORT_DRAWER_MIN_WIDTH,
  SHORT_STUDIO_HEIGHT,
  usePanelSize,
  useTouch,
} from "../ui/size";
import { UiContext } from "../ui/ui-context";
import { ToolsHeader, StatusLine } from "./header";
import { Toast } from "./toast";
import { DesignStage, KitStage } from "./stage";

export type { DesignStudioProps } from "../state/studio-context";

interface ToolsProps {
  /** The design the tools were opened for. */
  designId: string | null;
  /** Open the New design dialog, for templates, systems and imported markup. */
  startCreate?: boolean;
  onClose(designId: string | null): void;
}

/**
 * Amble's tools for one design, opened over the Design interface: the preview and source with
 * comments, element editing, tweaks, history, variants, design systems, checks, decks and export.
 */
export function DesignStudio({
  designId,
  startCreate = false,
  onClose,
  ...props
}: DesignStudioProps & ToolsProps) {
  // The studio's own size decides the arrangement: a phone held sideways is a wide window
  // and a desktop split pane is a narrow studio.
  const [size, onLayout] = usePanelSize();
  const coarse = useTouch();
  // A native app is driven by a finger even where there is no media query to ask.
  const touch = coarse || props.layout.platform !== "web";
  const compact = props.layout.compact || (size !== null && size.width < COMPACT_STUDIO_WIDTH);
  const short = size !== null && size.height < SHORT_STUDIO_HEIGHT;
  const layout = useMemo(() => ({ ...props.layout, compact }), [props.layout, compact]);
  const value = useStudioValue({ ...props, layout }, { short, touch });
  const ui = useMemo(() => uiValue(value), [value]);
  return (
    <StudioContext.Provider value={value}>
      <UiContext.Provider value={ui}>
        <View onLayout={onLayout} style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
          <StudioBody designId={designId} startCreate={startCreate} onClose={onClose} />
        </View>
      </UiContext.Provider>
    </StudioContext.Provider>
  );
}

/** Opens what the tools were asked for, and leaves once there is nothing left to work on. */
function useToolsTarget({ designId, startCreate, onClose }: Required<ToolsProps>): () => void {
  const { data, session } = useStudio();
  const [started, setStarted] = useState(false);
  const { active, createOpen } = session.state;

  useEffect(() => {
    if (started || !data.snapshot) return;
    setStarted(true);
    // What the caller asked for wins over what an earlier visit left on screen.
    if (designId && data.artifacts.some((artifact) => artifact.id === designId)) {
      session.openDesign(designId);
    } else session.showGallery();
    session.setCreateOpen(startCreate);
  }, [started, data.snapshot, data.artifacts, designId, startCreate, session]);

  // Dialog cancelled, design deleted or kit closed: go back.
  const idle = started && active.kind === "gallery" && !createOpen;
  useEffect(() => {
    if (idle) onClose(designId);
  }, [idle, designId, onClose]);

  return () => onClose(session.activeDesignId ?? designId);
}

function StudioBody({ designId, startCreate, onClose }: Required<ToolsProps>) {
  const { data, session, compact, short, styles } = useStudio();
  const { snapshotQuery } = data;
  const { active, fullscreen, createOpen } = session.state;
  const back = useToolsTarget({ designId, startCreate, onClose });

  if (snapshotQuery.isPending) {
    return (
      <View style={styles.screen}>
        <ToolsHeader onBack={back} />
        <Text style={[styles.notice, { padding: 16 }]}>{t("status.loading")}</Text>
      </View>
    );
  }
  if (snapshotQuery.isError && !data.snapshot) {
    return (
      <View style={styles.screen}>
        <ToolsHeader onBack={back} />
        <View style={{ padding: 16, gap: 8 }}>
          <Text style={styles.danger}>
            {snapshotQuery.error instanceof Error
              ? snapshotQuery.error.message
              : t("status.readFailed")}
          </Text>
          <View style={styles.row}>
            <Button label={t("common.retry")} onPress={() => void snapshotQuery.refetch()} />
          </View>
        </View>
      </View>
    );
  }

  const inStage = active.kind !== "gallery";
  const chrome = !fullscreen;
  // A low phone studio puts the back bar and the toolbar on one row.
  const merged = compact && short && inStage;
  return (
    <View style={[styles.screen, { position: "relative" }]}>
      {chrome && !merged ? <ToolsHeader onBack={back} /> : null}
      {/* Above the footer: a toolbar menu that reaches the window bottom must not slip under it. */}
      <View style={{ flex: 1, minHeight: 0, minWidth: 0, zIndex: 2 }}>
        {inStage ? (
          <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
            <View style={merged ? { flexDirection: "row", zIndex: 10 } : { zIndex: 10 }}>
              {merged && chrome ? (
                <View style={{ flex: 1, minWidth: 0 }}>
                  <ToolsHeader onBack={back} />
                </View>
              ) : null}
              <View style={merged ? { flexShrink: 0, minWidth: "55%" } : null}>
                <StudioToolbar />
              </View>
            </View>
            <StageArea>{active.kind === "design" ? <DesignStage /> : <KitStage />}</StageArea>
          </View>
        ) : null}
      </View>
      <StatusBar />
      {createOpen ? <CreateModal /> : null}
      <Toast />
    </View>
  );
}

/** Busy and error messages, with the open design's details. */
function StatusBar() {
  const { styles, data, session, compact, short, actions } = useStudio();
  const { active, fullscreen } = session.state;
  const chrome = !fullscreen;
  const activeStatus =
    Boolean(actions.error || actions.busy) ||
    (data.snapshotQuery.isError && Boolean(data.snapshot));
  if (active.kind !== "design" && !activeStatus) return null;
  return (
    <View
      style={[
        styles.statusBar,
        compact && !short
          ? {
              width: "100%",
              minWidth: 0,
              flexDirection: "column",
              alignItems: "stretch",
              paddingHorizontal: 12,
              paddingVertical: 4,
            }
          : null,
        !chrome && !activeStatus ? { display: "none" } : null,
      ]}
    >
      <StatusLine />
      {active.kind === "design" ? <MetaFooter hidden={!chrome} /> : null}
    </View>
  );
}

/**
 * The stage and its side panel. The dock is a column while the stage keeps its minimum width;
 * on narrower layouts it becomes a drawer over the stage so the preview is never squeezed.
 */
function StageArea({ children }: { children: ReactNode }) {
  const { compact, short } = useStudio();
  const [size, onLayout] = usePanelSize();
  const width = size?.width ?? null;
  // A low, wide stage keeps the side panel beside the design; a bottom sheet would cover it.
  const sideDrawer = short && width !== null && width >= SHORT_DRAWER_MIN_WIDTH;
  const sheet = compact && !sideDrawer;
  const overlay = sideDrawer || (!compact && dockMode(width) === "overlay");
  return (
    <View
      onLayout={onLayout}
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        flexDirection: sheet ? "column" : "row",
        // Own stacking context: the drawer stays below the toolbar's open menus.
        position: "relative",
        zIndex: 1,
      }}
    >
      <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>{children}</View>
      <SidePanelHost overlay={overlay} sheet={sheet} containerWidth={width} />
    </View>
  );
}
