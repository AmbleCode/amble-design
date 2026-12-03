import { useCallback } from "react";
import { Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { designKindLabels, type DesignArtifact } from "../../shared/design";
import { variantLabel } from "../../shared/variants";
import { t } from "../i18n";
import { CardActions } from "../revisions/card-actions";
import { useStudio } from "../state/studio-context";
import { Button, Eyebrow } from "../ui/controls";
import { kindTagStyle } from "../ui/kind-tag";
import { RADIUS, SPACE } from "../ui/tokens";
import { formatUpdated } from "./gallery-filter";
import { Thumbnail } from "./thumbnail";

const CARD_THUMB_HEIGHT = 150;
const ROW_THUMB = { width: 96, height: 64 };
/** The continue hero: a fixed-height feature card with a taller thumbnail on the left. */
const HERO_HEIGHT = 280;
const HERO_THUMB_ASPECT = 0.66;

/** One design in the gallery: a card on wide layouts, a compact row on phones. */
export function DesignCard({
  artifact,
  loadThumbnail,
  width,
  hero = false,
}: {
  artifact: DesignArtifact;
  loadThumbnail: boolean;
  /** Card width; compact rows fill the list width. */
  width: number;
  /** Feature this card as the full-width "Continue" hero (wide layouts only). */
  hero?: boolean;
}) {
  const { styles, compact, platform, session, data, theme } = useStudio();
  const original = variantLabel(data.artifacts, artifact);
  const updated = formatUpdated(artifact.updatedAt, Date.now());
  const kindLabel = designKindLabels[artifact.kind];
  const variantPart = artifact.variantOf
    ? ` · ${original ? t("variants.ofTitle", { title: original }) : t("variants.variant")}`
    : "";
  const meta = `${kindLabel} · r${artifact.revision} · ${updated}${variantPart}`;
  const metaLine = `${kindLabel} · r${artifact.revision}${variantPart}`;
  const tag = kindTagStyle(artifact.kind, theme.colors.surface1, theme.colors.foreground);
  // The kind is a coloured tag, so the caption keeps only revision, age and variant.
  const detail = `r${artifact.revision} · ${updated}${variantPart}`;
  const open = () => session.openDesign(artifact.id);
  const label = t("gallery.open", { title: artifact.title, kind: kindLabel });

  // Web-only hover lift: React Native Web supplies `hovered` to the style function.
  const lift = useCallback(
    (base: StyleProp<ViewStyle>) =>
      ({ hovered }: { pressed: boolean; hovered?: boolean }): StyleProp<ViewStyle> => [
        base,
        platform === "web" && hovered ? styles.cardHover : null,
      ],
    [platform, styles.cardHover],
  );

  if (compact) {
    // Actions sit on their own line below the row so long titles keep the full row width.
    return (
      <View style={[styles.card, { width, padding: SPACE.sm, gap: SPACE.sm }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={open}
          style={[styles.row, { minWidth: 0, gap: SPACE.md }]}
        >
          <Thumbnail
            artifact={artifact}
            width={ROW_THUMB.width}
            height={ROW_THUMB.height}
            enabled={loadThumbnail}
          />
          <View style={{ flex: 1, minWidth: 0, justifyContent: "center", gap: 2 }}>
            <Text style={styles.title} numberOfLines={1}>
              {artifact.title}
            </Text>
            <Text style={styles.caption} numberOfLines={1}>
              {meta}
            </Text>
          </View>
        </Pressable>
        <CardActions artifact={artifact} />
      </View>
    );
  }

  if (hero) {
    // A floating shadow on this inner row draws as a square box over the card; dim it instead.
    const heroRow = ({
      hovered,
    }: {
      pressed: boolean;
      hovered?: boolean;
    }): StyleProp<ViewStyle> => [
      { flexDirection: "row", alignItems: "stretch", gap: SPACE.lg },
      platform === "web" && hovered ? { opacity: 0.88 } : null,
    ];
    const thumbHeight = HERO_HEIGHT - SPACE.md * 2;
    const thumbWidth = Math.round(thumbHeight / HERO_THUMB_ASPECT);
    // The whole card opens the design; the Open button and CardActions are siblings of that
    // Pressable so pressing them never opens the card twice or nests buttons.
    return (
      <View style={[styles.card, { width, padding: SPACE.md, gap: SPACE.sm }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={open}
          style={heroRow}
        >
          <View
            style={{
              width: thumbWidth,
              flexShrink: 0,
              borderRadius: RADIUS.md,
              overflow: "hidden",
            }}
          >
            <Thumbnail
              artifact={artifact}
              width={thumbWidth}
              height={thumbHeight}
              enabled={loadThumbnail}
            />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: SPACE.xs }}>
            <Eyebrow>{t("gallery.continue")}</Eyebrow>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {artifact.title}
            </Text>
            <Text style={styles.caption} numberOfLines={1}>
              {metaLine}
            </Text>
            <Text style={styles.caption}>{t("gallery.lastEdited", { time: updated })}</Text>
          </View>
        </Pressable>
        <View style={[styles.row, { flexWrap: "wrap", gap: SPACE.sm }]}>
          <Button
            variant="primary"
            label={t("gallery.openAction")}
            accessibilityLabel={t("gallery.openDesign", { title: artifact.title })}
            onPress={open}
          />
          <CardActions artifact={artifact} />
        </View>
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={open}
      style={lift({ width })}
    >
      <View style={styles.card}>
        <View style={{ padding: SPACE.sm, gap: SPACE.sm }}>
          <View style={{ borderRadius: RADIUS.md, overflow: "hidden" }}>
            <Thumbnail artifact={artifact} height={CARD_THUMB_HEIGHT} enabled={loadThumbnail} />
          </View>
          <View style={{ paddingHorizontal: SPACE.xs, gap: 2 }}>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {artifact.title}
            </Text>
            <View style={[styles.row, { minWidth: 0 }]}>
              <View style={tag.pill}>
                <Text style={tag.text}>{kindLabel}</Text>
              </View>
              <Text style={[styles.caption, { flexShrink: 1 }]} numberOfLines={1}>
                {detail}
              </Text>
            </View>
          </View>
          <CardActions artifact={artifact} />
        </View>
      </View>
    </Pressable>
  );
}
