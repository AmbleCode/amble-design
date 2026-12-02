import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import { onWindowKey } from "../deck/dom";
import { t } from "../i18n";
import { useArtifactOps } from "../revisions/artifact-ops";
import { useFocusVisible } from "../ui/focus-visible";
import { useStudio } from "../state/studio-context";
import { Icon } from "@amble/plugin/client/react-native";
import { IconButton, Menu, type MenuEntry } from "../ui/controls";

/** Show the "all tabs" list once this many designs are open. */
export const TAB_OVERFLOW_AT = 4;

/**
 * Gallery tab, one tab per open design, and the kit preview tab while a kit is open. The strip
 * scrolls; the menus on the right cover many tabs (jump to any, close, move, duplicate) and
 * Ctrl+Alt+Left/Right switches to the previous or next design tab.
 */
export function TabStrip({ embedded = false }: { embedded?: boolean }) {
  const { styles, theme, data, session, platform } = useStudio();
  const ops = useArtifactOps();
  const { focusVisible, focusProps } = useFocusVisible();
  const { active, openIds, kit } = session.state;
  const titleOf = (id: string) =>
    data.artifacts.find((artifact) => artifact.id === id)?.title ?? id;
  const scroller = useRef<ScrollView | null>(null);
  const offsets = useRef<Record<string, number>>({});
  const activeId = active.kind === "design" ? active.id : null;
  const { cycleTab } = session;

  useEffect(() => {
    return onWindowKey((event) => {
      if (!(event.ctrlKey || event.metaKey) || !event.altKey) return;
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      cycleTab(event.key === "ArrowRight" ? 1 : -1);
    });
  }, [cycleTab]);

  // Keep the selected tab in view when there are more tabs than fit.
  useEffect(() => {
    if (!activeId) return;
    const x = offsets.current[activeId];
    if (x !== undefined) scroller.current?.scrollTo({ x: Math.max(0, x - 48), animated: true });
  }, [activeId, openIds.length]);

  const index = activeId ? openIds.indexOf(activeId) : -1;
  const tabEntries: MenuEntry[] = openIds.map((id) => ({
    id: `tab-${id}`,
    label: titleOf(id),
    selected: id === activeId,
    onPress: () => session.openDesign(id),
  }));
  const actionEntries: MenuEntry[] = activeId
    ? [
        {
          id: "duplicate",
          label: t("ops.duplicate"),
          disabled: ops.pending,
          onPress: () => ops.duplicate(activeId, true),
        },
        {
          id: "move-left",
          label: t("tabs.moveLeft"),
          disabled: index <= 0,
          onPress: () => session.moveTab(activeId, -1),
        },
        {
          id: "move-right",
          label: t("tabs.moveRight"),
          disabled: index < 0 || index >= openIds.length - 1,
          onPress: () => session.moveTab(activeId, 1),
        },
        {
          id: "gallery-earlier",
          label: t("tabs.galleryEarlier"),
          disabled: ops.pending || !ops.canMove(activeId, -1),
          onPress: () => ops.move(activeId, -1),
        },
        {
          id: "gallery-later",
          label: t("tabs.galleryLater"),
          disabled: ops.pending || !ops.canMove(activeId, 1),
          onPress: () => ops.move(activeId, 1),
        },
        {
          id: "next",
          label: t("tabs.next"),
          hint: t("tabs.shortcut.next"),
          disabled: openIds.length < 2,
          onPress: () => session.cycleTab(1),
        },
        {
          id: "previous",
          label: t("tabs.previous"),
          hint: t("tabs.shortcut.previous"),
          disabled: openIds.length < 2,
          onPress: () => session.cycleTab(-1),
        },
        { id: "close", label: t("tabs.closeThis"), onPress: () => session.closeDesign(activeId) },
        {
          id: "close-others",
          label: t("tabs.closeOthers"),
          disabled: openIds.length < 2,
          onPress: () => {
            for (const id of openIds) if (id !== activeId) session.closeDesign(id);
          },
        },
      ]
    : [];

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        minWidth: 0,
        borderBottomWidth: embedded ? 0 : 1,
        borderBottomColor: theme.colors.border,
        backgroundColor: theme.colors.surface1,
        // Above the toolbar and stage so the open menus are not covered.
        position: "relative",
        zIndex: 20,
      }}
    >
      <ScrollView
        ref={scroller}
        horizontal
        style={{ flex: 1, minWidth: 0 }}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 4, paddingHorizontal: 12, alignItems: "stretch" }}
      >
        <Pressable
          {...focusProps}
          accessibilityRole="tab"
          accessibilityLabel={t("tabs.gallery")}
          accessibilityState={{ selected: active.kind === "gallery" }}
          onPress={session.showGallery}
          style={({
            pressed,
            ...state
          }: {
            pressed: boolean;
            hovered?: boolean;
            focused?: boolean;
          }) => [
            styles.tab,
            active.kind === "gallery" ? styles.tabActive : null,
            platform === "web" && state.hovered ? styles.controlHover : null,
            pressed ? styles.controlPressed : null,
            platform === "web" && state.focused && focusVisible ? styles.focusRing : null,
          ]}
        >
          <Icon name="LayoutGrid" size={14} color={theme.colors.foregroundMuted} />
          <Text style={active.kind === "gallery" ? styles.tabTextActive : styles.tabText}>
            {t("tabs.gallery")}
          </Text>
        </Pressable>
        {openIds.map((id) => {
          const selected = active.kind === "design" && active.id === id;
          return (
            <ClosableTab
              key={id}
              title={titleOf(id)}
              closeLabel={t("tabs.close", { title: titleOf(id) })}
              selected={selected}
              onOpen={() => session.openDesign(id)}
              onClose={() => session.closeDesign(id)}
              onLayout={(event) => {
                offsets.current[id] = event.nativeEvent.layout.x;
              }}
            />
          );
        })}
        <IconButton
          icon="Plus"
          accessibilityLabel={t("gallery.new")}
          onPress={() => session.setCreateOpen(true)}
          tone="toolbar"
        />
        {kit ? (
          <ClosableTab
            title={t("tabs.kit", { name: kit.name })}
            closeLabel={t("tabs.closeKit")}
            selected={active.kind === "kit"}
            onOpen={() => session.openKit(kit)}
            onClose={session.closeKit}
          />
        ) : null}
      </ScrollView>
      {openIds.length >= TAB_OVERFLOW_AT ? (
        <View style={{ paddingRight: 8 }}>
          <Menu
            label={t("tabs.all", { count: openIds.length })}
            entries={tabEntries}
            align="right"
          />
        </View>
      ) : null}
      {activeId ? (
        <View style={{ paddingRight: 12 }}>
          <Menu label={t("tabs.menu")} entries={actionEntries} align="right" />
        </View>
      ) : null}
    </View>
  );
}

/** The close target remains keyboard reachable while its glyph recedes on inactive web tabs. */
function ClosableTab({
  title,
  closeLabel,
  selected,
  onOpen,
  onClose,
  onLayout,
}: {
  title: string;
  closeLabel: string;
  selected: boolean;
  onOpen(): void;
  onClose(): void;
  onLayout?(event: LayoutChangeEvent): void;
}) {
  const { styles, theme, platform, touch } = useStudio();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, focusProps } = useFocusVisible();
  const closeFocus = useFocusVisible();
  return (
    <View
      onLayout={onLayout}
      onPointerEnter={() => {
        if (platform === "web") setHovered(true);
      }}
      onPointerLeave={() => setHovered(false)}
      style={[
        styles.tab,
        selected ? styles.tabActive : null,
        { paddingVertical: 0, minWidth: 0 },
        hovered ? styles.controlHover : null,
      ]}
    >
      <Pressable
        {...focusProps}
        accessibilityRole="tab"
        accessibilityLabel={title}
        accessibilityState={{ selected }}
        onPress={onOpen}
        style={({ pressed, ...state }: { pressed: boolean; focused?: boolean }) => [
          { flexShrink: 1, minWidth: 0, minHeight: 32, justifyContent: "center" },
          pressed ? styles.controlPressed : null,
          platform === "web" && state.focused && focusVisible ? styles.focusRing : null,
        ]}
      >
        <Text numberOfLines={1} style={selected ? styles.tabTextActive : styles.tabText}>
          {title}
        </Text>
      </Pressable>
      <Pressable
        {...closeFocus.focusProps}
        accessibilityRole="button"
        accessibilityLabel={closeLabel}
        onPress={onClose}
        style={({ pressed, ...state }: { pressed: boolean; focused?: boolean }) => [
          styles.iconButton,
          touch ? styles.compactTarget : null,
          // No hover on touch, so the close button stays visible there.
          { opacity: platform !== "web" || touch || selected || hovered || state.focused ? 1 : 0 },
          pressed ? styles.controlPressed : null,
          platform === "web" && state.focused && closeFocus.focusVisible ? styles.focusRing : null,
        ]}
      >
        <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
      </Pressable>
    </View>
  );
}
