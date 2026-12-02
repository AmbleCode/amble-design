import { useCallback, useState } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { Button } from "../ui/controls";
import { deckKeyAction, slideCounter, stepSlide } from "./deck-model";
import { NotesDrawer } from "./notes-drawer";
import { Presenter } from "./presenter";
import { SlideFrame } from "./slide-frame";
import { ThumbnailRail } from "./thumbnail-rail";
import type { DeckView } from "./use-deck";

/**
 * The stage for a deck design: thumbnail rail, the shown slide, previous/next, a notes drawer and
 * the presenter. The slide is the deck's own HTML, one slide visible at a time (see SlideFrame).
 */
export function DeckStage({ deck }: { deck: DeckView }) {
  const { styles, compact, short, session, data } = useStudio();
  const railBelow = compact && !short;
  const { slide, count, info, html } = deck;
  const [box, setBox] = useState({ width: 0, height: 0 });
  const title = data.document?.artifact.title ?? "";
  const current = info.slides[slide]!;
  const { notesOpen, presenting } = session.state;

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setBox((previous) =>
      Math.abs(previous.width - width) < 1 && Math.abs(previous.height - height) < 1
        ? previous
        : { width, height },
    );
  };

  const go = useCallback(
    (index: number) => session.setSlide(stepSlide(index, 0, count)),
    [count, session],
  );
  const onKeyDown = useCallback(
    (event: { key: string; preventDefault(): void }) => {
      // The presenter (a portal) handles its own keys; React would also bubble them to this view.
      if (session.state.presenting) return;
      const action = deckKeyAction(event.key);
      if (!action || action === "exit" || action === "fullscreen") return;
      event.preventDefault();
      if (action === "next") go(slide + 1);
      else if (action === "previous") go(slide - 1);
      else if (action === "first") go(0);
      else if (action === "last") go(count - 1);
      else if (action === "notes") session.setNotesOpen(!notesOpen);
    },
    [count, go, notesOpen, session, slide],
  );

  return (
    <View
      accessibilityLabel={t("deck.stage")}
      focusable
      // react-native-web forwards key events; the cast keeps native typings happy.
      {...({ onKeyDown } as object)}
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        overflow: "hidden",
        flexDirection: railBelow ? "column-reverse" : "row",
      }}
    >
      <ThumbnailRail html={html} info={info} current={slide} horizontal={railBelow} onSelect={go} />
      <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
        <View
          onLayout={onLayout}
          style={{
            flex: 1,
            minHeight: 0,
            alignItems: "center",
            justifyContent: "center",
            padding: 12,
          }}
        >
          {box.width > 0 ? (
            <SlideFrame
              html={html}
              info={info}
              index={slide}
              title={t("deck.frameTitle", { title, number: slide + 1 })}
              width={Math.max(0, box.width - 24)}
              height={Math.max(0, box.height - 24)}
            />
          ) : null}
        </View>
        <View style={[styles.row, { paddingHorizontal: 12, paddingBottom: 8, flexWrap: "wrap" }]}>
          <Button label={t("deck.previous")} disabled={slide <= 0} onPress={() => go(slide - 1)} />
          <Text accessibilityLabel={t("deck.counter")} style={styles.buttonText}>
            {slideCounter(slide, count)}
          </Text>
          <Button
            label={t("deck.next")}
            disabled={slide >= count - 1}
            onPress={() => go(slide + 1)}
          />
          <Text style={[styles.caption, { flex: 1 }]} numberOfLines={1}>
            {current.title}
          </Text>
          {compact ? (
            <Button label={t("deck.present")} onPress={() => session.setPresenting(true)} />
          ) : null}
        </View>
        {notesOpen ? <NotesDrawer slide={current} total={count} /> : null}
      </View>
      {presenting ? <Presenter deck={deck} title={title} /> : null}
    </View>
  );
}
