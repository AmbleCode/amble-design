import { useMemo, useState } from "react";
import { ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import { designKindLabels } from "../../shared/design";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { Button, Chip, EmptyState, Field } from "../ui/controls";
import { LAYOUT, SPACE } from "../ui/tokens";
import { DesignCard } from "./design-card";
import {
  filterArtifacts,
  GALLERY_KIND_FILTERS,
  GALLERY_PAGE_SIZE,
  type GalleryKindFilter,
} from "./gallery-filter";
import { NewDesignTile } from "./new-design-tile";
import { ExamplesTab, HubNav, RECENT_COUNT, ResourcesTab, type HubTab } from "./hub";

const GAP = 16;

/**
 * The home view, laid out like Open CoDesign's hub: a Continue hero over the most recent design,
 * an underlined hub tab row, then a responsive grid (a list on phones) of design thumbnails.
 */
export function Gallery() {
  const { styles, compact, data, session } = useStudio();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<GalleryKindFilter>("all");
  const [pages, setPages] = useState(1);
  const [width, setWidth] = useState(0);
  const [hub, setHub] = useState<HubTab>("all");

  const visible = useMemo(
    () => filterArtifacts(data.artifacts, query, kind),
    [data.artifacts, query, kind],
  );
  const recent = useMemo(
    () => [...data.artifacts].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, RECENT_COUNT),
    [data.artifacts],
  );
  const showDesigns = hub === "recent" || hub === "all";
  const shown = hub === "recent" ? recent : visible.slice(0, pages * GALLERY_PAGE_SIZE);
  const onLayout = (event: LayoutChangeEvent) =>
    setWidth(Math.floor(event.nativeEvent.layout.width));

  const inner = Math.max(0, width - SPACE.lg * 2);
  const columns = compact
    ? 1
    : Math.max(1, Math.floor((inner + GAP) / (LAYOUT.galleryCardMinWidth + GAP)));
  const cardWidth = compact ? inner : Math.floor((inner - GAP * (columns - 1)) / columns);

  // The Continue hero is the first grid card, made larger; it must not add a second iframe.
  const heroActive = showDesigns && shown.length > 0 && !compact;
  const hero = heroActive ? shown[0] : null;
  const rest = heroActive ? shown.slice(1) : shown;

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: SPACE.lg, gap: SPACE.lg }}
      onLayout={onLayout}
    >
      <View style={[styles.row, { flexWrap: "wrap", justifyContent: "space-between" }]}>
        <HubNav value={hub} onChange={setHub} />
        <Button
          label={t("gallery.new")}
          variant="primary"
          onPress={() => session.setCreateOpen(true)}
        />
      </View>

      {hub === "examples" ? <ExamplesTab /> : null}
      {hub === "resources" ? <ResourcesTab /> : null}

      {hub === "all" && data.artifacts.length > 0 ? (
        <>
          <Field
            accessibilityLabel={t("gallery.search")}
            placeholder={t("gallery.search")}
            value={query}
            onChangeText={(value) => {
              setQuery(value);
              setPages(1);
            }}
          />
          <View style={styles.wrap}>
            {GALLERY_KIND_FILTERS.map((option) => (
              <Chip
                key={option}
                label={option === "all" ? t("gallery.filter.all") : designKindLabels[option]}
                active={kind === option}
                onPress={() => {
                  setKind(option);
                  setPages(1);
                }}
              />
            ))}
          </View>
        </>
      ) : null}

      {showDesigns ? (
        data.artifacts.length === 0 ? (
          <EmptyState title={t("gallery.empty.title")} body={t("gallery.empty.body")} />
        ) : shown.length === 0 ? (
          <Text style={styles.notice}>{t("gallery.noMatch")}</Text>
        ) : (
          <View style={{ flexDirection: compact ? "column" : "row", flexWrap: "wrap", gap: GAP }}>
            {width === 0 ? null : (
              <>
                {hero ? <DesignCard artifact={hero} loadThumbnail width={inner} hero /> : null}
                {compact ? null : <NewDesignTile width={cardWidth} />}
                {rest.map((artifact) => (
                  <DesignCard
                    key={artifact.id}
                    artifact={artifact}
                    loadThumbnail
                    width={cardWidth}
                  />
                ))}
              </>
            )}
          </View>
        )
      ) : null}
      {hub === "all" && shown.length < visible.length ? (
        <View style={{ alignItems: "flex-start" }}>
          <Button label={t("gallery.more")} onPress={() => setPages((value) => value + 1)} />
        </View>
      ) : null}
    </ScrollView>
  );
}
