import { useCallback } from "react";
import { Pressable, Text, View } from "react-native";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";

/** The primary "Start a new design" tile, the first card in the hub grid. */
export function NewDesignTile({ width }: { width: number }) {
  const { styles, session } = useStudio();
  const { setCreateOpen } = session;
  const open = useCallback(() => setCreateOpen(true), [setCreateOpen]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("gallery.tile")}
      onPress={open}
      // Match the card thumbnails' row height by stretching into the grid line.
      style={[styles.newTile, { width, height: "auto", alignSelf: "stretch", minHeight: 150 }]}
    >
      <View style={styles.newTileIcon}>
        <Text style={styles.newTilePlus}>+</Text>
      </View>
      <Text style={styles.newTileTitle}>{t("gallery.tile")}</Text>
      <Text style={[styles.caption, { textAlign: "center", paddingHorizontal: 12 }]}>
        {t("gallery.tile.hint")}
      </Text>
    </Pressable>
  );
}
