import { useMemo, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { t } from "../i18n";
import type { StudioPanel } from "../panels/registry";
import { useStudio } from "../state/studio-context";
import { Button, Chip, Field, PanelSection, Segmented } from "../ui/controls";
import { RADIUS, SPACE } from "../ui/tokens";
import { SystemBaton } from "./system-baton";
import { useSystemFile } from "./system-data";
import { SystemFrame } from "./system-frame";
import {
  entriesForTheme,
  excerpt,
  filterSystems,
  hasDarkTokens,
  indexSystemFiles,
  localeName,
  parseSystemManifest,
  readableOn,
  systemTokens,
  systemUsedByHtml,
  type ThemeMode,
} from "./system-model";

const SYSTEMS_SHOWN = 12;
const SWATCHES_SHOWN = 24;

function Section({
  title,
  children,
  collapsed,
  onToggle,
}: {
  title: string;
  children: ReactNode;
  collapsed?: boolean;
  onToggle?: () => void;
}) {
  const { styles } = useStudio();
  if (!onToggle) {
    return <PanelSection title={title}>{children}</PanelSection>;
  }
  return (
    <View style={styles.panelSection}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: !collapsed }}
        onPress={onToggle}
        style={styles.panelSectionHeader}
      >
        <Text accessibilityRole="header" style={styles.eyebrow}>
          {title}
        </Text>
        <Text style={styles.notice}>{collapsed ? "+" : "−"}</Text>
      </Pressable>
      {collapsed ? null : children}
    </View>
  );
}

function PageViewer({
  systemId,
  systemName,
  pages,
  emptyLabel,
}: {
  systemId: string;
  systemName: string;
  pages: readonly { path: string; label: string }[];
  emptyLabel: string;
}) {
  const { styles } = useStudio();
  const [selected, setSelected] = useState<string | null>(null);
  const path = pages.find((page) => page.path === selected)?.path ?? pages[0]?.path ?? null;
  const file = useSystemFile(systemId, path, path !== null);
  if (pages.length === 0) return <Text style={styles.notice}>{emptyLabel}</Text>;
  const label = pages.find((page) => page.path === path)?.label ?? "";
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.wrap}>
        {pages.map((page) => (
          <Chip
            key={page.path}
            label={page.label}
            active={page.path === path}
            onPress={() => setSelected(page.path)}
          />
        ))}
      </View>
      <SystemFrame
        html={file.data?.file?.content}
        title={t("system.frame.title", { name: systemName, page: label })}
        loading={file.isPending}
        failed={file.isError}
      />
    </View>
  );
}

function Tokens({
  css,
  json,
  mode,
  onMode,
}: {
  css: string | null;
  json: string | null;
  mode: ThemeMode;
  onMode(mode: ThemeMode): void;
}) {
  const { styles, theme } = useStudio();
  const tokens = useMemo(() => systemTokens(css, json), [css, json]);
  if (!tokens) return <Text style={styles.notice}>{t("system.tokens.none")}</Text>;
  const dark = hasDarkTokens(tokens.colors);
  const colors = entriesForTheme(tokens.colors, dark ? mode : "light");
  const families = tokens.typography.filter(
    (entry) => entry.property === "fontFamily" && entry.theme === undefined,
  );
  const sizes = tokens.typography.filter(
    (entry) => entry.property === "fontSize" && entry.theme === undefined,
  );
  const radii = tokens.radii.filter((entry) => entry.theme === undefined);
  const spacing = tokens.spacing.filter((entry) => entry.theme === undefined);
  return (
    <View style={{ gap: 10 }}>
      {dark ? (
        <Segmented<ThemeMode>
          value={mode}
          onChange={onMode}
          options={[
            { value: "light", label: t("system.mode.light") },
            { value: "dark", label: t("system.mode.dark") },
          ]}
        />
      ) : null}
      {colors.length > 0 ? (
        <View style={{ gap: 6 }}>
          <Text style={styles.caption}>{t("system.tokens.colors")}</Text>
          <View style={styles.wrap}>
            {colors.slice(0, SWATCHES_SHOWN).map((entry) => (
              <View
                key={entry.name}
                accessibilityLabel={`${entry.name} ${entry.hex ?? entry.value}`}
                style={{ width: 64 }}
              >
                <View
                  style={{
                    height: 40,
                    borderRadius: RADIUS.sm,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    backgroundColor:
                      entry.hex ?? (entry.value.startsWith("var(") ? "transparent" : entry.value),
                    justifyContent: "flex-end",
                    padding: 3,
                  }}
                >
                  <Text
                    style={{ fontSize: 9, color: readableOn(entry.hex) ?? theme.colors.foreground }}
                  >
                    {entry.hex ?? ""}
                  </Text>
                </View>
                <Text numberOfLines={1} style={styles.caption}>
                  {entry.name}
                </Text>
              </View>
            ))}
          </View>
          {colors.length > SWATCHES_SHOWN ? (
            <Text style={styles.caption}>
              {t("system.tokens.more", { count: colors.length - SWATCHES_SHOWN })}
            </Text>
          ) : null}
        </View>
      ) : null}
      {families.length > 0 || sizes.length > 0 ? (
        <View style={{ gap: 4 }}>
          <Text style={styles.caption}>{t("system.tokens.type")}</Text>
          {families.slice(0, 4).map((entry) => (
            <View key={entry.name}>
              <Text
                numberOfLines={1}
                style={[styles.body, { fontFamily: entry.value, fontSize: 18 }]}
              >
                {t("system.tokens.sample")}
              </Text>
              <Text
                numberOfLines={1}
                style={styles.caption}
              >{`${entry.name}: ${entry.value}`}</Text>
            </View>
          ))}
          {sizes.length > 0 ? (
            <Text style={styles.caption}>
              {sizes
                .slice(0, 8)
                .map((entry) => `${entry.name} ${entry.value}`)
                .join(" · ")}
            </Text>
          ) : null}
        </View>
      ) : null}
      {radii.length > 0 ? (
        <View style={{ gap: 4 }}>
          <Text style={styles.caption}>{t("system.tokens.radii")}</Text>
          <Text style={styles.notice}>
            {radii
              .slice(0, 8)
              .map((entry) => `${entry.name} ${entry.value}`)
              .join(" · ")}
          </Text>
        </View>
      ) : null}
      {spacing.length > 0 ? (
        <View style={{ gap: 4 }}>
          <Text style={styles.caption}>{t("system.tokens.spacing")}</Text>
          <Text style={styles.notice}>
            {spacing
              .slice(0, 8)
              .map((entry) => `${entry.name} ${entry.value}`)
              .join(" · ")}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function SystemPage({ systemId }: { systemId: string }) {
  const studio = useStudio();
  const { data, styles, actions, platform } = studio;
  const summary = data.systems.find((system) => system.id === systemId);
  const name = summary?.name ?? systemId;
  const overview = useSystemFile(systemId, null);
  const files = useMemo(() => overview.data?.preset.files ?? [], [overview.data]);
  const manifestFile = useSystemFile(systemId, "manifest.json", files.includes("manifest.json"));
  const manifest = useMemo(
    () => parseSystemManifest(manifestFile.data?.file?.content),
    [manifestFile.data],
  );
  const index = useMemo(() => indexSystemFiles(files, manifest), [files, manifest]);
  const css = useSystemFile(systemId, "tokens.css", index.tokensCss);
  const json = useSystemFile(systemId, "design-tokens.json", index.tokensJson && !index.tokensCss);

  const [mode, setMode] = useState<ThemeMode>("light");
  const [locale, setLocale] = useState<string | null>(null);
  const [open, setOpen] = useState({ pages: false, samples: false });

  const kitPath = mode === "dark" && index.kits.dark ? index.kits.dark : index.kits.light;
  const kit = useSystemFile(systemId, kitPath, kitPath !== null);
  const localePath = index.locales.find((item) => item.code === locale)?.path ?? null;
  const localized = useSystemFile(systemId, localePath, localePath !== null);
  const designText = localePath ? localized.data?.file?.content : overview.data?.file?.content;

  if (overview.isPending) return <Text style={styles.notice}>{t("system.loading", { name })}</Text>;
  if (overview.isError) return <Text style={styles.danger}>{t("system.loadFailed")}</Text>;
  const preset = overview.data.preset;

  return (
    <View style={{ gap: SPACE.sm }}>
      <View style={[styles.section, { gap: SPACE.xs }]}>
        <Text style={styles.title}>{preset.name}</Text>
        <Text numberOfLines={4} style={styles.notice}>
          {manifest?.description ?? preset.summary}
        </Text>
        <Text style={styles.caption}>
          {[
            manifest?.category ?? summary?.category,
            t("system.files", { count: preset.files.length }),
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
        <Text style={styles.caption}>
          {t("system.provenance", {
            license: preset.license,
            origin: manifest?.origin ?? t("system.provenance.default"),
          })}
        </Text>
        <View style={styles.wrap}>
          <Button
            variant="primary"
            label={t("system.use")}
            disabled={Boolean(actions.busy) || !data.snapshot}
            onPress={() =>
              actions.create({
                title: t("system.newTitle", { name: preset.name }),
                kind: "page",
                starterId: "landing",
                systemId,
                templateId: "",
              })
            }
          />
        </View>
      </View>

      <Section title={t("system.tokens")}>
        <Tokens
          css={css.data?.file?.content ?? null}
          json={json.data?.file?.content ?? null}
          mode={mode}
          onMode={setMode}
        />
      </Section>

      <Section title={t("system.kit")}>
        {kitPath === null ? (
          <Text style={styles.notice}>{t("system.kit.none")}</Text>
        ) : (
          <View style={{ gap: 8 }}>
            {index.kits.dark ? (
              <Segmented<ThemeMode>
                value={mode}
                onChange={setMode}
                options={[
                  { value: "light", label: t("system.mode.light") },
                  { value: "dark", label: t("system.mode.dark") },
                ]}
              />
            ) : null}
            <View style={styles.wrap}>
              <Button
                label={t("system.kit.save")}
                disabled={Boolean(actions.busy) || !data.snapshot}
                onPress={() => actions.exportKit(systemId, kitPath, "design")}
              />
              <Button
                label={t("system.kit.useInWorkspace")}
                variant="ghost"
                disabled={Boolean(actions.busy)}
                onPress={() => actions.useInWorkspace(systemId, locale)}
              />
              <Button
                label={t("system.kit.reference")}
                variant="ghost"
                disabled={Boolean(actions.busy)}
                onPress={() => actions.copyKitReference(systemId, kitPath)}
              />
              <Button
                label={t("system.kit.copy")}
                variant="ghost"
                disabled={Boolean(actions.busy)}
                onPress={() => actions.exportKit(systemId, kitPath, "copy")}
              />
              {platform === "web" ? (
                <>
                  <Button
                    label={t("system.kit.download")}
                    variant="ghost"
                    disabled={Boolean(actions.busy)}
                    onPress={() => actions.exportKit(systemId, kitPath, "archive")}
                  />
                  <Button
                    label={t("system.kit.open")}
                    variant="ghost"
                    disabled={Boolean(actions.busy)}
                    onPress={() => actions.viewKit(systemId, kitPath)}
                  />
                </>
              ) : null}
            </View>
            <SystemFrame
              html={kit.data?.file?.content}
              title={t("system.frame.title", { name: preset.name, page: t("system.kit") })}
              loading={kit.isPending}
              failed={kit.isError}
              aspect={0.8}
            />
          </View>
        )}
      </Section>

      <Section
        title={t("system.pages")}
        collapsed={!open.pages}
        onToggle={() => setOpen((value) => ({ ...value, pages: !value.pages }))}
      >
        <PageViewer
          systemId={systemId}
          systemName={preset.name}
          pages={index.previewPages}
          emptyLabel={t("system.pages.none")}
        />
      </Section>

      <Section
        title={t("system.samples")}
        collapsed={!open.samples}
        onToggle={() => setOpen((value) => ({ ...value, samples: !value.samples }))}
      >
        <PageViewer
          systemId={systemId}
          systemName={preset.name}
          pages={index.samples}
          emptyLabel={t("system.samples.none")}
        />
      </Section>

      <Section title={t("system.locale")}>
        <View style={styles.wrap}>
          <Chip
            label={t("system.locale.english")}
            active={locale === null}
            onPress={() => setLocale(null)}
          />
          {index.locales.map((item) => (
            <Chip
              key={item.code}
              label={localeName(item.code)}
              active={item.code === locale}
              onPress={() => setLocale(item.code)}
            />
          ))}
        </View>
        {index.locales.length === 0 ? (
          <Text style={styles.caption}>{t("system.locale.none")}</Text>
        ) : null}
        <Text style={styles.caption}>{localePath ?? "DESIGN.md"}</Text>
        {localePath && localized.isPending ? (
          <Text style={styles.caption}>{t("system.loadingFile")}</Text>
        ) : (
          <Text selectable style={[styles.notice, { fontFamily: "monospace" }]}>
            {designText ? excerpt(designText, 1_400) : t("system.loadFailed")}
          </Text>
        )}
      </Section>

      <Section title={t("system.baton")}>
        <SystemBaton
          systemId={systemId}
          systemName={preset.name}
          content={designText ?? null}
          locale={locale}
        />
      </Section>
    </View>
  );
}

function SystemPanel() {
  const studio = useStudio();
  const { data, styles } = studio;
  const [query, setQuery] = useState("");
  const [pages, setPages] = useState(1);
  const usedBy = systemUsedByHtml(data.document?.html);
  const [selected, setSelected] = useState<string | null>(null);
  const systems = data.systems;
  const matches = useMemo(() => filterSystems(systems, query), [systems, query]);
  const activeId =
    systems.find((system) => system.id === selected)?.id ??
    systems.find((system) => system.id === usedBy)?.id ??
    systems[0]?.id ??
    null;

  if (data.presetsQuery.isPending) {
    return <Text style={[styles.notice, { padding: SPACE.md }]}>{t("system.loadingList")}</Text>;
  }
  if (systems.length === 0) {
    return (
      <View style={{ padding: SPACE.md }}>
        <Text style={styles.notice}>{t("system.empty")}</Text>
      </View>
    );
  }
  const shown = matches.slice(0, pages * SYSTEMS_SHOWN);
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingVertical: SPACE.sm, gap: SPACE.sm }}
    >
      <PanelSection title={t("panels.system.picker")}>
        {systems.length > 8 ? (
          <Field
            accessibilityLabel={t("system.search")}
            placeholder={t("system.search")}
            value={query}
            onChangeText={(next) => {
              setQuery(next);
              setPages(1);
            }}
          />
        ) : null}
        <View style={styles.wrap}>
          {shown.map((system) => (
            <Chip
              key={system.id}
              label={system.name}
              active={system.id === activeId}
              onPress={() => setSelected(system.id)}
            />
          ))}
          {shown.length < matches.length ? (
            <Button
              label={t("system.more")}
              variant="ghost"
              onPress={() => setPages((count) => count + 1)}
            />
          ) : null}
        </View>
        {matches.length === 0 ? (
          <Text style={styles.notice}>{t("system.noMatch", { query })}</Text>
        ) : null}
        {usedBy && usedBy === activeId ? (
          <Text style={styles.caption}>{t("system.usedByDesign")}</Text>
        ) : null}
      </PanelSection>
      {activeId ? <SystemPage key={activeId} systemId={activeId} /> : null}
    </ScrollView>
  );
}

export const systemPanel: StudioPanel = {
  id: "system",
  title: () => t("system.title"),
  order: 100,
  available: (studio) => studio.session.state.active.kind === "design",
  Component: SystemPanel,
};
