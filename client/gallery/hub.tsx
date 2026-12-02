import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { DesignPresetSummary } from "../../shared/presets";
import { initialChoice } from "../create/create-model";
import { previewPath } from "../create/preset-filter";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { Button, Field } from "../ui/controls";
import { RADIUS } from "../ui/tokens";
import { ScaledFrame } from "./thumbnail";

export type HubTab = "recent" | "all" | "examples" | "resources";
export const HUB_TABS: readonly HubTab[] = ["recent", "all", "examples", "resources"];
/** Recent shows this many of the latest edited designs, as upstream's Recent tab does. */
export const RECENT_COUNT = 6;
const PAGE = 24;

function HubTabButton({
  tab,
  active,
  onChange,
}: {
  tab: HubTab;
  active: boolean;
  onChange(tab: HubTab): void;
}) {
  const { styles } = useStudio();
  const press = useCallback(() => onChange(tab), [onChange, tab]);
  const label = t(`hub.tab.${tab}`);
  const state = useMemo(() => ({ selected: active }), [active]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={state}
      onPress={press}
      style={active ? styles.hubTabActive : styles.hubTab}
    >
      <Text style={active ? styles.hubTabTextActive : styles.hubTabText}>{label}</Text>
    </Pressable>
  );
}

/**
 * Upstream TopBar hub navigation: flat tabs, a tint and an accent rule under the active one.
 * These are selected-state buttons, not ARIA tabs: the design tab strip owns role=tab, and its
 * tests count those to prove a design opened or not.
 */
export function HubNav({ value, onChange }: { value: HubTab; onChange(tab: HubTab): void }) {
  const { styles } = useStudio();
  return (
    <View accessibilityLabel={t("hub.tabs")} style={styles.hubNav}>
      {HUB_TABS.map((tab) => (
        <HubTabButton key={tab} tab={tab} active={tab === value} onChange={onChange} />
      ))}
    </View>
  );
}

const PREVIEW_WIDTH = 232;
const PREVIEW_HEIGHT = 150;

/**
 * Rendered HTML entry for a preset card: a template's example page or a system's kit. Nothing
 * shows when the preset has no HTML entry, on native, or when it fails to load.
 */
function PresetThumbnail({ preset }: { preset: DesignPresetSummary }) {
  const { data, platform, theme } = useStudio();
  const path = previewPath(preset);
  const hasHtml = platform === "web" && Boolean(path);
  const query = useQuery({
    queryKey: ["amble-design-preset-preview", preset.kind, preset.id, path],
    queryFn: () =>
      data.getPreset({ ...data.scope, kind: preset.kind, id: preset.id, path: path ?? undefined }),
    enabled: hasHtml,
    staleTime: 10 * 60_000,
    retry: false,
  });
  const frameStyle = useMemo(
    () => ({
      width: PREVIEW_WIDTH,
      height: PREVIEW_HEIGHT,
      overflow: "hidden" as const,
      borderRadius: RADIUS.sm,
      backgroundColor: theme.colors.surface2,
    }),
    [theme.colors.surface2],
  );
  const html = query.data?.file?.mediaType.includes("html") ? query.data.file.content : undefined;
  if (!hasHtml || query.isError) return null;
  return (
    <View accessibilityLabel={`${preset.name} preview`} style={frameStyle}>
      {html ? (
        <ScaledFrame
          html={html}
          title={preset.name}
          width={PREVIEW_WIDTH}
          height={PREVIEW_HEIGHT}
        />
      ) : null}
    </View>
  );
}

function PresetCard({
  preset,
  action,
  onAction,
  disabled,
  preview,
}: {
  preset: DesignPresetSummary;
  action: string;
  onAction(preset: DesignPresetSummary): void;
  disabled: boolean;
  preview?: boolean;
}) {
  const { styles } = useStudio();
  const press = useCallback(() => onAction(preset), [onAction, preset]);
  return (
    <View style={styles.presetCard}>
      {preview ? <PresetThumbnail preset={preset} /> : null}
      <Text style={styles.title} numberOfLines={1}>
        {preset.name}
      </Text>
      {preset.category ? <Text style={styles.caption}>{preset.category}</Text> : null}
      <Text style={styles.notice} numberOfLines={3}>
        {preset.summary}
      </Text>
      <View style={styles.presetAction}>
        <Button label={action} disabled={disabled} onPress={press} />
      </View>
    </View>
  );
}

/** Catalogue templates as examples: one press creates a design from the template. */
export function ExamplesTab() {
  const { styles, data, actions } = useStudio();
  const busy = Boolean(actions.busy) || !data.snapshot;
  const [limit, setLimit] = useState(PAGE);
  const { create } = actions;
  const use = useCallback(
    (preset: DesignPresetSummary) =>
      create({ ...initialChoice, title: preset.name, templateId: preset.id }),
    [create],
  );
  const more = useCallback(() => setLimit((value) => value + PAGE), []);
  return (
    <View style={styles.hubSection}>
      <Text style={styles.heading}>{t("hub.examples.title")}</Text>
      {data.templates.length === 0 ? (
        <Text style={styles.notice}>{t("hub.examples.empty")}</Text>
      ) : (
        <View style={styles.hubGrid}>
          {data.templates.slice(0, limit).map((preset) => (
            <PresetCard
              key={preset.id}
              preset={preset}
              action={t("hub.examples.use")}
              preview
              disabled={busy}
              onAction={use}
            />
          ))}
        </View>
      )}
      {limit < data.templates.length ? (
        <View style={styles.hubMore}>
          <Button label={t("gallery.more")} onPress={more} />
        </View>
      ) : null}
    </View>
  );
}

/** Bundled design systems; View kit opens the read-only kit tab. */
export function ResourcesTab() {
  const { styles, data, actions } = useStudio();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle
      ? data.systems.filter((item) =>
          `${item.name} ${item.summary} ${item.category ?? ""}`.toLowerCase().includes(needle),
        )
      : data.systems;
  }, [data.systems, query]);
  const { viewKit } = actions;
  const view = useCallback((preset: DesignPresetSummary) => viewKit(preset.id), [viewKit]);
  const search = useCallback((value: string) => {
    setQuery(value);
    setLimit(PAGE);
  }, []);
  const more = useCallback(() => setLimit((value) => value + PAGE), []);
  return (
    <View style={styles.hubSection}>
      <Text style={styles.heading}>{t("hub.resources.title")}</Text>
      {data.systems.length === 0 ? (
        <Text style={styles.notice}>{t("hub.resources.empty")}</Text>
      ) : (
        <>
          <Field
            accessibilityLabel={t("hub.resources.search")}
            placeholder={t("hub.resources.search")}
            value={query}
            onChangeText={search}
          />
          {matches.length === 0 ? (
            <Text style={styles.notice}>{t("hub.resources.noMatch")}</Text>
          ) : null}
          <View style={styles.hubGrid}>
            {matches.slice(0, limit).map((preset) => (
              <PresetCard
                key={preset.id}
                preset={preset}
                action={t("hub.resources.view")}
                preview
                disabled={Boolean(actions.busy)}
                onAction={view}
              />
            ))}
          </View>
          {limit < matches.length ? (
            <View style={styles.hubMore}>
              <Button label={t("gallery.more")} onPress={more} />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}
