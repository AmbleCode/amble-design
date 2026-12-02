import type { DesignKind } from "../../shared/design";
import { mix } from "./tint";
import { FONT, RADIUS, SPACE } from "./tokens";

// OpenDesign tags each project kind with its own hue (`.design-card-tag.tag-*`). These are the
// ink colours it uses; the fill and border are mixed from the host surface so both themes work.
const KIND_INK: Record<DesignKind, string> = {
  page: "#2348b8",
  deck: "#b15e00",
  "one-pager": "#0a7ea4",
  "ui-kit": "#6d4ff5",
};

/** Pill colours for a design kind on the given surface and ink (foreground) colours. */
export function kindTagStyle(kind: DesignKind, surface: string, foreground: string) {
  // On a dark surface the ink is lifted toward the foreground so the label keeps its contrast.
  const dark = relativeLuma(surface) < 0.4;
  const ink = dark ? mix(foreground, KIND_INK[kind], 0.55) : KIND_INK[kind];
  return {
    pill: {
      alignSelf: "flex-start" as const,
      paddingHorizontal: SPACE.sm,
      paddingVertical: 1,
      borderRadius: RADIUS.pill,
      borderWidth: 1,
      borderColor: mix(ink, surface, 0.28),
      backgroundColor: mix(ink, surface, 0.1),
    },
    text: { color: ink, fontSize: FONT.eyebrow + 1, fontWeight: "500" as const, lineHeight: 16 },
  };
}

function relativeLuma(color: string): number {
  const m = /(\d+)[^\d]+(\d+)[^\d]+(\d+)/u.exec(color);
  if (!m) return 1;
  return (0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3])) / 255;
}
