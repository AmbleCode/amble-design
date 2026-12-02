import { useMemo } from "react";
import { View } from "react-native";
import { deckSlideDocument, type DeckInfo } from "../../shared/deck";
import { PREVIEW_SANDBOX, THUMBNAIL_SANDBOX } from "../frames";
import { useDomFrame } from "../preview/use-dom-frame";
import { fitScale } from "./deck-model";

const OVERSCAN = 1.004;

/**
 * One slide of a deck in a sandboxed frame, scaled to fit `width` by `height`.
 *
 * Navigation needs no script bridge: the frame's document is the deck with every other slide
 * hidden (`hide`, scripts allowed, used by the stage and presenter) or reduced to the slide alone
 * (`isolate`, no scripts, used by the rail), so moving to another slide only swaps the frame's
 * srcdoc. The sandbox is unchanged: scripts without same-origin for the stage, none for thumbnails.
 */
export function SlideFrame({
  html,
  info,
  index,
  title,
  width,
  height,
  thumbnail,
}: {
  html: string;
  info: DeckInfo;
  index: number;
  title: string;
  width: number;
  height: number;
  thumbnail?: boolean;
}) {
  const canvas = info.canvas;
  const scale = fitScale({ width, height }, canvas);
  const document = useMemo(
    () => deckSlideDocument(html, info, index, thumbnail ? "isolate" : "hide"),
    [html, info, index, thumbnail],
  );
  const attach = useDomFrame({
    sandbox: thumbnail ? THUMBNAIL_SANDBOX : PREVIEW_SANDBOX,
    title,
    html: document,
    width: canvas.width,
    height: canvas.height,
    // A hair of overscan: the host clips it, and the last row and column of the scaled document
    // never blend with the frame's white backdrop (a visible 1px line on dark decks otherwise).
    scale: (scale || 1) * OVERSCAN,
    // The host owns navigation and keyboard focus, so the frame takes no pointer input.
    interactive: false,
  });
  return (
    <View
      ref={attach}
      accessibilityLabel={title}
      style={{
        position: "relative",
        width: Math.floor(canvas.width * scale),
        height: Math.floor(canvas.height * scale),
        overflow: "hidden",
        backgroundColor: "transparent",
      }}
    />
  );
}
