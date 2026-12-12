import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View, type LayoutChangeEvent } from "react-native";
import { designKindLabels, type DesignArtifact } from "../../shared/design";
import { THUMBNAIL_SANDBOX } from "../frames";
import { t } from "../i18n";
import { useDomFrame } from "../preview/use-dom-frame";
import { useStudio } from "../state/studio-context";
import { LAYOUT, RADIUS, SPACE } from "../ui/tokens";
import { thumbnailQueue } from "./thumbnail-queue";

/** Below this height (compact rows) the placeholder drops the title; the row shows it beside. */
const SMALL_THUMBNAIL = 100;

/** Frame that renders the design's real HTML, scaled down, with no script and no pointer input. */
export function ScaledFrame({
  html,
  title,
  width,
  height,
}: {
  html: string;
  title: string;
  width: number;
  height: number;
}) {
  const viewport = LAYOUT.thumbnailViewport;
  const scale = width / viewport.width;
  const attach = useDomFrame({
    sandbox: THUMBNAIL_SANDBOX,
    title,
    html,
    width: viewport.width,
    height: Math.ceil(height / scale),
    scale,
    interactive: false,
  });
  return (
    <View ref={attach} style={{ width, height, overflow: "hidden", backgroundColor: "#ffffff" }} />
  );
}

/**
 * What a thumbnail shows until the real frame is ready: the design's kind (and, on cards tall
 * enough, its title) over a skeleton, plus a visible loading or error state with a retry.
 */
function ThumbnailPlaceholder({
  artifact,
  state,
  small,
  onRetry,
}: {
  artifact: DesignArtifact;
  state: "loading" | "error" | "idle";
  small: boolean;
  onRetry(): void;
}) {
  const { styles, theme } = useStudio();
  const bar = { height: SPACE.sm, borderRadius: RADIUS.sm, backgroundColor: theme.colors.border };
  return (
    <View
      style={{
        flex: 1,
        alignSelf: "stretch",
        alignItems: "center",
        justifyContent: "center",
        gap: small ? SPACE.xs : SPACE.sm,
        padding: small ? SPACE.xs : SPACE.md,
      }}
    >
      {small ? null : (
        <>
          <Text style={[styles.title, { textAlign: "center" }]} numberOfLines={2}>
            {artifact.title}
          </Text>
          {state === "loading" ? (
            <View style={{ alignSelf: "stretch", gap: SPACE.xs, opacity: 0.6 }}>
              <View style={[bar, { width: "70%" }]} />
              <View style={[bar, { width: "45%" }]} />
            </View>
          ) : null}
        </>
      )}
      <Text style={styles.caption} numberOfLines={1}>
        {designKindLabels[artifact.kind]}
      </Text>
      {state === "loading" ? (
        <View accessibilityLiveRegion="polite" style={[styles.row, { gap: SPACE.xs }]}>
          <ActivityIndicator size="small" color={theme.colors.foregroundMuted} />
          {small ? null : <Text style={styles.caption}>{t("gallery.thumb.loading")}</Text>}
        </View>
      ) : null}
      {state === "error" ? (
        <View style={[styles.row, { gap: SPACE.xs, flexWrap: "wrap", justifyContent: "center" }]}>
          {small ? null : <Text style={styles.danger}>{t("gallery.thumb.error")}</Text>}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("gallery.thumb.retryLabel", { title: artifact.title })}
            onPress={onRetry}
            hitSlop={SPACE.sm}
          >
            <Text style={[styles.caption, { color: theme.colors.accent, fontWeight: "500" }]}>
              {t("gallery.thumb.retry")}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/** The slice of the browser's IntersectionObserver this file uses (the package has no DOM lib). */
interface VisibilityObserver {
  observe(target: unknown): void;
  disconnect(): void;
}
type VisibilityObserverConstructor = new (
  callback: (entries: { isIntersecting: boolean }[]) => void,
  options: { rootMargin: string },
) => VisibilityObserver;

/**
 * Whether the node is on screen. `null` until the browser has reported once, so the loader never
 * guesses; `true` straight away where IntersectionObserver is missing (native, old webviews).
 */
function useOnScreen(node: unknown, platform: string): boolean | null {
  const [visible, setVisible] = useState<boolean | null>(null);
  useEffect(() => {
    if (platform !== "web") return;
    const element = node as { getBoundingClientRect?: unknown } | null;
    if (!element) return;
    const Observer = (globalThis as { IntersectionObserver?: VisibilityObserverConstructor })
      .IntersectionObserver;
    if (typeof Observer !== "function" || typeof element.getBoundingClientRect !== "function") {
      setVisible(true);
      return;
    }
    const observer = new Observer(
      (entries) => {
        const last = entries[entries.length - 1];
        if (last) setVisible(last.isIntersecting);
      },
      { rootMargin: "240px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [node, platform]);
  return visible;
}

/**
 * A design's thumbnail. Reads the stored document (shared with the design cache and kept per
 * revision) through a bounded queue that serves on-screen cards first. Shows a skeleton with the
 * title and kind while it loads, and a retry when reading fails or the client cannot render
 * frames.
 */
export function Thumbnail({
  artifact,
  height,
  width: fixedWidth,
  enabled,
}: {
  artifact: DesignArtifact;
  /** Fixed height. The width fills the card unless `width` is given. */
  height: number;
  width?: number;
  enabled: boolean;
}) {
  const { data, platform, theme } = useStudio();
  const queryClient = useQueryClient();
  const [measured, setMeasured] = useState(0);
  const [node, setNode] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [queued, setQueued] = useState(false);
  const settled = useRef<string | null>(null);
  const web = platform === "web";
  const visible = useOnScreen(node, platform);

  const queryKey = data.documentKey(artifact.id);
  // The queue owns when the read starts, so this observer never fetches. staleTime is Infinity: a
  // cached document is current until the snapshot invalidates it because the revision moved.
  const query = useQuery({
    queryKey,
    queryFn: () => data.read({ ...data.scope, artifactId: artifact.id }),
    enabled: false,
    staleTime: Infinity,
  });
  const held = query.data?.artifact;
  const needsLoad = !held || held.revision < artifact.revision || query.isStale;
  const keyText = queryKey.join("/");

  useEffect(() => {
    if (!enabled || !web || !needsLoad || visible === null) return;
    const marker = `${keyText}:${artifact.revision}:${attempt}`;
    if (settled.current === marker) return;
    let live = true;
    setQueued(true);
    const job = thumbnailQueue.enqueue(visible ? "visible" : "background", async () => {
      await queryClient.prefetchQuery({
        queryKey,
        queryFn: () => data.read({ ...data.scope, artifactId: artifact.id }),
        staleTime: Infinity,
      });
      settled.current = marker;
    });
    void job.done.then(() => {
      if (live) setQueued(false);
      return undefined;
    });
    return () => {
      live = false;
      job.cancel();
    };
    // queryKey and data change identity per render; keyText and the revision describe them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, web, needsLoad, visible, keyText, artifact.revision, attempt, queryClient]);

  const width = fixedWidth ?? measured;
  const onLayout = (event: LayoutChangeEvent) => {
    if (fixedWidth === undefined) setMeasured(Math.floor(event.nativeEvent.layout.width));
  };
  const html = query.data?.html;
  const showFrame = web && Boolean(html) && width > 0;
  const failed = web && !html && query.isError && !queued && !query.isFetching;
  const loading =
    enabled && web && !showFrame && !failed && (query.data === undefined || width === 0);
  const state = failed ? "error" : loading ? "loading" : "idle";

  return (
    <View
      ref={setNode}
      onLayout={onLayout}
      accessibilityLabel={`${artifact.title} thumbnail`}
      accessibilityState={{ busy: loading }}
      style={{
        width: fixedWidth ?? "100%",
        height,
        overflow: "hidden",
        backgroundColor: theme.colors.surface2,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: fixedWidth === undefined ? 0 : RADIUS.sm,
      }}
    >
      {showFrame ? (
        <ScaledFrame html={html!} title={artifact.title} width={width} height={height} />
      ) : (
        <ThumbnailPlaceholder
          artifact={artifact}
          state={state}
          small={height < SMALL_THUMBNAIL}
          onRetry={() => {
            settled.current = null;
            setAttempt((value) => value + 1);
          }}
        />
      )}
    </View>
  );
}
