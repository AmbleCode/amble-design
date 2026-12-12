import { useCallback, useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { deckKeyAction, slideCounter, stepSlide } from "./deck-model";
import {
  enterFullscreen,
  isFullscreen,
  leaveFullscreen,
  onFullscreenExit,
  onWindowKey,
} from "./dom";
import { SlideFrame } from "./slide-frame";
import type { DeckView } from "./use-deck";

const NOTES_HEIGHT = 150;
// react-native-web style prop that React Native's typings do not list.
const NO_OUTLINE = { outlineStyle: "none" } as object;

const BAR_TARGET = {
  minWidth: 44,
  minHeight: 44,
  alignItems: "center",
  justifyContent: "center",
} as const;

/**
 * Presenter mode: the slide fills a full-viewport layer (the browser goes fullscreen when it
 * allows), with keyboard control, a slide counter and optional speaker notes.
 *
 * Keys: arrows, Page Up/Down, Space and Enter move; Home and End jump; N shows the notes;
 * F toggles browser fullscreen; Esc leaves.
 */
export function Presenter({ deck, title }: { deck: DeckView; title: string }) {
  const { session, styles, theme } = useStudio();
  const { slide, count, info, html } = deck;
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [notes, setNotes] = useState(false);
  const enteredFullscreen = useRef(false);
  const { setSlide, setPresenting } = session;
  // The session API is rebuilt on every state change; the fullscreen effect must not restart with it.
  const stopRef = useRef(setPresenting);
  stopRef.current = setPresenting;

  const exit = useCallback(() => setPresenting(false), [setPresenting]);
  const go = useCallback(
    (index: number) => setSlide(stepSlide(index, 0, count)),
    [setSlide, count],
  );

  useEffect(() => {
    let alive = true;
    void enterFullscreen().then((entered) => {
      if (alive) enteredFullscreen.current = entered;
      return undefined;
    });
    const stopWatching = onFullscreenExit(() => {
      // The browser left fullscreen (Esc): that ends the presentation too.
      if (enteredFullscreen.current) {
        enteredFullscreen.current = false;
        stopRef.current(false);
      }
    });
    return () => {
      alive = false;
      stopWatching?.();
      enteredFullscreen.current = false;
      void leaveFullscreen();
    };
  }, []);

  useEffect(() => {
    return onWindowKey((event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const action = deckKeyAction(event.key);
      if (!action) return;
      event.preventDefault();
      if (action === "next") go(slide + 1);
      else if (action === "previous") go(slide - 1);
      else if (action === "first") go(0);
      else if (action === "last") go(count - 1);
      else if (action === "notes") setNotes((value) => !value);
      else if (action === "exit") exit();
      else if (action === "fullscreen") {
        if (isFullscreen()) {
          enteredFullscreen.current = false;
          void leaveFullscreen();
        } else {
          void enterFullscreen().then((entered) => {
            enteredFullscreen.current = entered;
            return undefined;
          });
        }
      }
    });
  }, [count, exit, go, slide]);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setBox((previous) =>
      Math.abs(previous.width - width) < 1 && Math.abs(previous.height - height) < 1
        ? previous
        : { width, height },
    );
  };

  const current = info.slides[slide]!;
  // The notes panel is a sibling of the measured area, so the area already excludes it.
  // Chrome colours follow the host theme; only the slide backdrop stays black.
  const bar = { color: theme.colors.foreground, fontSize: 13 } as const;

  return (
    <Modal visible animationType="none" onRequestClose={exit}>
      <View
        accessibilityLabel={t("deck.presenter")}
        style={{ flex: 1, backgroundColor: "#000000" }}
      >
        <View
          onLayout={onLayout}
          style={{ flex: 1, minHeight: 0, alignItems: "center", justifyContent: "center" }}
        >
          {box.width > 0 ? (
            <SlideFrame
              html={html}
              info={info}
              index={slide}
              title={t("deck.frameTitle", { title, number: slide + 1 })}
              width={box.width}
              height={box.height}
            />
          ) : null}
          <View
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: 0,
              right: 0,
              flexDirection: "row",
            }}
          >
            <Pressable
              accessibilityLabel={t("deck.previous")}
              // The click zones are a pointer convenience; keys and the bar buttons are the focus path.
              focusable={false}
              onPress={() => go(slide - 1)}
              style={{ flex: 1, ...NO_OUTLINE }}
            />
            <Pressable
              accessibilityLabel={t("deck.next")}
              focusable={false}
              onPress={() => go(slide + 1)}
              style={{ flex: 2, ...NO_OUTLINE }}
            />
          </View>
        </View>
        {notes ? (
          <ScrollView
            accessibilityLabel={t("deck.notes.drawer")}
            style={{ height: NOTES_HEIGHT, flexGrow: 0, backgroundColor: theme.colors.surface1 }}
            contentContainerStyle={{ padding: 16 }}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: 18, lineHeight: 26 }}>
              {current.notes || t("deck.notes.none")}
            </Text>
          </ScrollView>
        ) : null}
        <View
          style={[
            styles.row,
            {
              paddingHorizontal: 16,
              paddingVertical: 10,
              backgroundColor: theme.colors.surface1,
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
              flexWrap: "wrap",
            },
          ]}
        >
          <Pressable
            style={BAR_TARGET}
            accessibilityRole="button"
            accessibilityLabel={t("deck.previous")}
            onPress={() => go(slide - 1)}
          >
            <Text style={bar}>‹</Text>
          </Pressable>
          <Text accessibilityLabel={t("deck.counter")} style={bar}>
            {slideCounter(slide, count)}
          </Text>
          <Pressable
            style={BAR_TARGET}
            accessibilityRole="button"
            accessibilityLabel={t("deck.next")}
            onPress={() => go(slide + 1)}
          >
            <Text style={bar}>›</Text>
          </Pressable>
          <Text style={[bar, { flex: 1, opacity: 0.7 }]} numberOfLines={1}>
            {current.title}
          </Text>
          <Pressable
            style={BAR_TARGET}
            accessibilityRole="button"
            accessibilityLabel={t("deck.presenter.notes")}
            onPress={() => setNotes((value) => !value)}
          >
            <Text style={bar}>
              {notes ? t("deck.presenter.hideNotes") : t("deck.presenter.showNotes")}
            </Text>
          </Pressable>
          <Pressable
            style={BAR_TARGET}
            accessibilityRole="button"
            accessibilityLabel={t("deck.presenter.exit")}
            onPress={exit}
          >
            <Text style={bar}>{t("deck.presenter.exit")}</Text>
          </Pressable>
        </View>
        <Text
          style={{
            position: "absolute",
            top: 8,
            left: 12,
            color: theme.colors.foregroundMuted,
            fontSize: 11,
          }}
        >
          {t("deck.presenter.hint")}
        </Text>
      </View>
    </Modal>
  );
}
