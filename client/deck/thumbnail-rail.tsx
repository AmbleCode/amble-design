import { useState } from "react";
import { Pressable, ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import type { DeckInfo } from "../../shared/deck";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { RADIUS } from "../ui/tokens";
import { visibleRange } from "./deck-model";
import { SlideFrame } from "./slide-frame";

const THUMB_WIDTH = 148;
const GAP = 10;

/**
 * Numbered thumbnails of every slide, each a script-free frame. Only the thumbnails near the
 * visible part of the rail are rendered as frames; the rest are numbered placeholders until they
 * scroll into range, so a long deck does not mount hundreds of documents.
 */
export function ThumbnailRail({
  html,
  info,
  current,
  horizontal,
  onSelect,
}: {
  html: string;
  info: DeckInfo;
  current: number;
  horizontal: boolean;
  onSelect(index: number): void;
}) {
  const { styles, theme } = useStudio();
  const [scroll, setScroll] = useState(0);
  const [viewport, setViewport] = useState(0);
  const thumbHeight = Math.round((THUMB_WIDTH * info.canvas.height) / info.canvas.width);
  const extent = (horizontal ? THUMB_WIDTH : thumbHeight) + GAP;
  const range = visibleRange(scroll, viewport || 600, extent, info.slides.length);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setViewport(Math.floor(horizontal ? width : height));
  };

  return (
    <View
      accessibilityLabel={t("deck.rail")}
      style={
        horizontal
          ? {
              width: 0,
              minWidth: "100%",
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
              backgroundColor: theme.colors.surface1,
            }
          : {
              width: THUMB_WIDTH + 52,
              borderRightWidth: 1,
              borderRightColor: theme.colors.border,
              backgroundColor: theme.colors.surface1,
            }
      }
    >
      <ScrollView
        horizontal={horizontal}
        // Zero intrinsic width: a long strip scrolls inside the stage instead of widening it.
        style={horizontal ? { width: 0, minWidth: "100%" } : undefined}
        onLayout={onLayout}
        scrollEventThrottle={64}
        onScroll={(event) =>
          setScroll(
            horizontal ? event.nativeEvent.contentOffset.x : event.nativeEvent.contentOffset.y,
          )
        }
        contentContainerStyle={{
          padding: 10,
          gap: GAP,
          flexDirection: horizontal ? "row" : "column",
        }}
      >
        {info.slides.map((slide) => {
          const selected = slide.index === current;
          const near = slide.index >= range.from && slide.index <= range.to;
          return (
            <Pressable
              key={slide.index}
              accessibilityRole="button"
              accessibilityLabel={t("deck.slideLabel", {
                number: slide.index + 1,
                title: slide.title,
              })}
              accessibilityState={{ selected }}
              onPress={() => onSelect(slide.index)}
              style={{
                flexDirection: horizontal ? "column" : "row",
                gap: 6,
                alignItems: "flex-start",
              }}
            >
              <Text
                style={[
                  styles.caption,
                  {
                    width: horizontal ? THUMB_WIDTH : 18,
                    textAlign: horizontal ? "left" : "right",
                  },
                  selected ? { color: theme.colors.accent, fontWeight: "700" } : null,
                ]}
              >
                {slide.index + 1}
              </Text>
              <View
                style={{
                  position: "relative",
                  width: THUMB_WIDTH,
                  height: thumbHeight,
                  borderRadius: RADIUS.sm,
                  overflow: "hidden",
                  borderWidth: 2,
                  borderColor: selected ? theme.colors.accent : theme.colors.border,
                  backgroundColor: theme.colors.surface2,
                }}
              >
                {near ? (
                  <SlideFrame
                    thumbnail
                    html={html}
                    info={info}
                    index={slide.index}
                    title={slide.title}
                    width={THUMB_WIDTH - 4}
                    height={thumbHeight - 4}
                  />
                ) : null}
                {selected ? (
                  <View pointerEvents="none" style={[styles.selectionBar, { top: 0, bottom: 0 }]} />
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
