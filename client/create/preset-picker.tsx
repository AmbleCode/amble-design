import { useEffect, useMemo, useState } from "react";
import { Icon } from "@amble/plugin/client/react-native";
import { Pressable, Text, View } from "react-native";
import type { DesignPresetSummary } from "../../shared/presets";
import { t } from "../i18n";
import { PreviewStage } from "../preview/preview-stage";
import { useStudio } from "../state/studio-context";
import { Button, Chip, Eyebrow, Field } from "../ui/controls";
import { RADIUS, SPACE } from "../ui/tokens";
import {
  ALL_CATEGORIES,
  categoryOptions,
  filterPresets,
  pagePresets,
  previewPath,
  PRESET_PAGE_SIZE,
  type PresetCategory,
} from "./preset-filter";

/** Search and category chips appear once the list is longer than this. */
const SEARCH_THRESHOLD = 8;

type PreviewState =
  | { status: "loading" }
  | { status: "ready"; html: string }
  | { status: "failed" };

/** One preset's entry page in the sandboxed preview, fetched when the user asks to see it. */
function PresetPreview({ preset, path }: { preset: DesignPresetSummary; path: string }) {
  const { data, styles, theme } = useStudio();
  const [state, setState] = useState<PreviewState>({ status: "loading" });

  useEffect(() => {
    let live = true;
    setState({ status: "loading" });
    data
      .getPreset({ ...data.scope, kind: preset.kind, id: preset.id, path })
      .then((result) => {
        if (live) setState({ status: "ready", html: result.file?.content ?? "" });
        return undefined;
      })
      .catch(() => {
        if (live) setState({ status: "failed" });
        return undefined;
      });
    return () => {
      live = false;
    };
    // data.getPreset changes identity on every render; the preset identity is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset.kind, preset.id, path]);

  if (state.status !== "ready") {
    return (
      <Text style={state.status === "failed" ? styles.danger : styles.notice}>
        {state.status === "failed"
          ? t("create.preset.previewFailed")
          : t("create.preset.previewLoading")}
      </Text>
    );
  }
  return (
    <View
      style={{
        height: 240,
        overflow: "hidden",
        borderRadius: RADIUS.md,
        borderWidth: 1,
        borderColor: theme.colors.border,
      }}
    >
      <PreviewStage html={state.html} title={`${preset.name}`} viewport="desktop" zoom={100} />
    </View>
  );
}

/**
 * Pick one preset from a searchable list. "None" is always first. Long lists (the catalogue has
 * about 150 systems and 100 templates) get a search box, category chips and a paged chip list, so
 * only one page of chips is ever rendered. Picking a preset with an HTML entry offers a preview.
 * `categories` is kept for callers that passed it; category chips now appear whenever there is
 * more than one category.
 */
export function PresetPicker({
  label,
  presets,
  value,
  onChange,
  emptyHint,
}: {
  label: string;
  presets: readonly DesignPresetSummary[];
  value: string;
  onChange(id: string): void;
  categories?: boolean;
  emptyHint: string;
}) {
  const { styles, platform, theme } = useStudio();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<PresetCategory>(ALL_CATEGORIES);
  const [pages, setPages] = useState(1);
  const [previewing, setPreviewing] = useState(false);
  const long = presets.length > SEARCH_THRESHOLD;
  const options = useMemo(() => categoryOptions(presets), [presets]);
  const matches = useMemo(
    () => filterPresets(presets, query, category),
    [presets, query, category],
  );
  const { shown, remaining } = pagePresets(matches, pages, PRESET_PAGE_SIZE);
  const selected = presets.find((preset) => preset.id === value);
  const selectedPreview = selected ? previewPath(selected) : null;

  useEffect(() => setPreviewing(false), [value]);

  const restart = () => setPages(1);

  const [open, setOpen] = useState(true);

  return (
    <View style={[styles.section, { gap: SPACE.sm }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? t("create.hide", { label }) : t("create.show", { label })}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        style={[styles.row, { alignItems: "center", gap: SPACE.sm }]}
      >
        <View style={{ flex: 1, gap: SPACE.xs }}>
          <Eyebrow>{label}</Eyebrow>
          <Text style={styles.body} numberOfLines={1}>
            {selected ? selected.name : t("create.none")}
          </Text>
        </View>
        {open && long ? (
          <Text style={styles.caption}>
            {t("create.preset.count", { shown: shown.length, total: matches.length })}
          </Text>
        ) : null}
        <Text style={styles.caption}>{open ? t("create.done") : t("create.browse")}</Text>
        <Icon
          name={open ? "ChevronUp" : "ChevronDown"}
          size={14}
          color={theme.colors.foregroundMuted}
        />
      </Pressable>
      {open ? (
        <>
          {long ? (
            <Field
              accessibilityLabel={t("create.search", { label })}
              placeholder={t("create.search", { label })}
              value={query}
              onChangeText={(next) => {
                setQuery(next);
                restart();
              }}
            />
          ) : null}
          {long && options.length > 1 ? (
            <View accessibilityLabel={t("create.preset.category")} style={styles.wrap}>
              <Chip
                label={t("gallery.filter.all")}
                active={category === ALL_CATEGORIES}
                onPress={() => {
                  setCategory(ALL_CATEGORIES);
                  restart();
                }}
              />
              {options.map((option) => (
                <Chip
                  key={option.id}
                  label={`${option.label} (${option.count})`}
                  active={category === option.id}
                  onPress={() => {
                    setCategory(option.id);
                    restart();
                  }}
                />
              ))}
            </View>
          ) : null}
          <View style={styles.wrap}>
            <Chip label={t("create.none")} active={value === ""} onPress={() => onChange("")} />
            {shown.map((preset) => (
              <Chip
                key={preset.id}
                label={preset.name}
                active={preset.id === value}
                onPress={() => onChange(preset.id)}
              />
            ))}
            {remaining > 0 ? (
              <Button
                label={t("gallery.more")}
                variant="ghost"
                onPress={() => setPages((n) => n + 1)}
              />
            ) : null}
          </View>
          {long && matches.length === 0 ? (
            <Text style={styles.notice}>{t("create.preset.noMatch", { query: query.trim() })}</Text>
          ) : null}
        </>
      ) : null}
      <Text style={styles.notice}>{selected ? selected.summary : emptyHint}</Text>
      {selected ? (
        <Text style={styles.caption}>
          {t("create.preset.meta", {
            category: selected.category ?? label,
            license: selected.license,
            count: selected.fileCount,
          })}
        </Text>
      ) : null}
      {selected && selectedPreview && platform === "web" ? (
        <View style={{ gap: 8, alignItems: "flex-start" }}>
          <Button
            label={previewing ? t("create.preset.hidePreview") : t("create.preset.preview")}
            accessibilityLabel={`${previewing ? t("create.preset.hidePreview") : t("create.preset.preview")} ${selected.name}`}
            onPress={() => setPreviewing((isOpen) => !isOpen)}
          />
          {previewing ? (
            <View style={{ alignSelf: "stretch" }}>
              <PresetPreview preset={selected} path={selectedPreview} />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
