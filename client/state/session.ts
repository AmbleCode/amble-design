import { useEffect, useMemo, useReducer } from "react";
import type { ViewportId, Zoom } from "../preview/viewport";

export type ActiveView = { kind: "gallery" } | { kind: "kit" } | { kind: "design"; id: string };

export type StageMode = "preview" | "code";

/**
 * An earlier revision shown in the stage instead of the live design (stream C). `base` is the
 * revision a diff compares against, or null for the current one.
 */
export interface RevisionView {
  revision: number;
  mode: "preview" | "diff";
  base: number | null;
}

export interface KitPreview {
  id: string;
  name: string;
  /** The preset file that was opened, such as `system/kit.html` or `components.html`. */
  path: string;
  html: string;
}

/** Everything about the studio that is view state rather than stored design data. */
export interface SessionState {
  active: ActiveView;
  /** Designs with a tab, in tab order. */
  openIds: string[];
  mode: StageMode;
  viewport: ViewportId;
  zoom: Zoom;
  fullscreen: boolean;
  /** Id of the open side panel from the panel registry, or null. */
  sidePanel: string | null;
  createOpen: boolean;
  kit: KitPreview | null;
  /** Zero-based slide shown for a deck (stream C). Reset when another design opens. */
  slide: number;
  presenting: boolean;
  notesOpen: boolean;
  revisionView: RevisionView | null;
  /** Show the design at desktop, tablet and mobile widths side by side. */
  breakpoints: boolean;
  /** Designs shown side by side (variants), or null. Reset when another design takes the stage. */
  compare: string[] | null;
}

export const initialSession: SessionState = {
  active: { kind: "gallery" },
  openIds: [],
  mode: "preview",
  viewport: "desktop",
  zoom: "fit",
  fullscreen: false,
  sidePanel: null,
  createOpen: false,
  kit: null,
  slide: 0,
  presenting: false,
  notesOpen: false,
  revisionView: null,
  breakpoints: false,
  compare: null,
};

export type SessionAction =
  | { type: "openDesign"; id: string }
  | { type: "closeDesign"; id: string }
  | { type: "showGallery" }
  | { type: "openKit"; kit: KitPreview }
  | { type: "closeKit" }
  | { type: "setMode"; mode: StageMode }
  | { type: "setViewport"; viewport: ViewportId }
  | { type: "setZoom"; zoom: Zoom }
  | { type: "toggleFullscreen" }
  | { type: "setSidePanel"; id: string | null }
  | { type: "setCreateOpen"; open: boolean }
  | { type: "moveTab"; id: string; delta: number }
  | { type: "cycleTab"; delta: number }
  | { type: "setSlide"; slide: number }
  | { type: "setPresenting"; presenting: boolean }
  | { type: "setNotesOpen"; open: boolean }
  | { type: "viewRevision"; view: RevisionView }
  | { type: "closeRevision" }
  | { type: "setBreakpoints"; on: boolean }
  | { type: "setCompare"; ids: readonly string[] | null }
  | { type: "prune"; ids: readonly string[] };

function sameView(left: ActiveView, right: ActiveView): boolean {
  if (left.kind !== right.kind) return false;
  return left.kind !== "design" || (right.kind === "design" && left.id === right.id);
}

function activate(state: SessionState, active: ActiveView): SessionState {
  const same = sameView(state.active, active);
  return {
    ...state,
    active,
    mode: "preview",
    fullscreen: false,
    // Per-design view state starts over when another design (or the gallery) takes the stage.
    ...(same ? {} : { slide: 0, presenting: false, revisionView: null, compare: null }),
  };
}

/** Move one entry of `ids` by `delta` places, clamped to the ends. */
export function moveId(ids: readonly string[], id: string, delta: number): string[] {
  const from = ids.indexOf(id);
  if (from < 0) return [...ids];
  const to = Math.max(0, Math.min(ids.length - 1, from + delta));
  if (to === from) return [...ids];
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case "openDesign": {
      const openIds = state.openIds.includes(action.id)
        ? state.openIds
        : [...state.openIds, action.id];
      return { ...activate(state, { kind: "design", id: action.id }), openIds, createOpen: false };
    }
    case "closeDesign": {
      const index = state.openIds.indexOf(action.id);
      if (index < 0) return state;
      const openIds = state.openIds.filter((id) => id !== action.id);
      const closingActive = state.active.kind === "design" && state.active.id === action.id;
      if (!closingActive) return { ...state, openIds };
      const next = openIds[index - 1] ?? openIds[index];
      return activate(
        { ...state, openIds },
        next ? { kind: "design", id: next } : { kind: "gallery" },
      );
    }
    case "showGallery":
      return activate(state, { kind: "gallery" });
    case "openKit":
      return { ...activate(state, { kind: "kit" }), kit: action.kit, createOpen: false };
    case "closeKit": {
      const back = state.openIds.at(-1);
      return {
        ...activate(
          { ...state, kit: null },
          back ? { kind: "design", id: back } : { kind: "gallery" },
        ),
      };
    }
    case "setMode":
      return { ...state, mode: action.mode };
    case "setViewport":
      return { ...state, viewport: action.viewport, zoom: "fit" };
    case "setZoom":
      return { ...state, zoom: action.zoom };
    case "toggleFullscreen":
      return { ...state, fullscreen: !state.fullscreen };
    case "setSidePanel":
      return { ...state, sidePanel: action.id };
    case "setCreateOpen":
      return { ...state, createOpen: action.open };
    case "moveTab":
      return { ...state, openIds: moveId(state.openIds, action.id, action.delta) };
    case "cycleTab": {
      if (state.openIds.length === 0) return state;
      const current = state.active.kind === "design" ? state.openIds.indexOf(state.active.id) : -1;
      const size = state.openIds.length;
      const next =
        current < 0 ? (action.delta > 0 ? 0 : size - 1) : (current + action.delta + size) % size;
      return activate(state, { kind: "design", id: state.openIds[next]! });
    }
    case "setSlide":
      return { ...state, slide: Math.max(0, Math.floor(action.slide)) };
    case "setPresenting":
      return { ...state, presenting: action.presenting };
    case "setNotesOpen":
      return { ...state, notesOpen: action.open };
    case "viewRevision":
      return { ...state, revisionView: action.view };
    case "closeRevision":
      return state.revisionView ? { ...state, revisionView: null } : state;
    case "setBreakpoints":
      return state.breakpoints === action.on ? state : { ...state, breakpoints: action.on };
    case "setCompare":
      return { ...state, compare: action.ids && action.ids.length >= 2 ? [...action.ids] : null };
    case "prune": {
      const alive = new Set(action.ids);
      const openIds = state.openIds.filter((id) => alive.has(id));
      const activeGone = state.active.kind === "design" && !alive.has(state.active.id);
      const compareLeft = state.compare ? state.compare.filter((id) => alive.has(id)) : null;
      const compare = compareLeft && compareLeft.length >= 2 ? compareLeft : null;
      const compareChanged = compare?.length !== state.compare?.length;
      if (openIds.length === state.openIds.length && !activeGone) {
        return compareChanged ? { ...state, compare } : state;
      }
      const fallback = openIds.at(-1);
      return activeGone
        ? activate(
            { ...state, openIds },
            fallback ? { kind: "design", id: fallback } : { kind: "gallery" },
          )
        : { ...state, openIds, compare };
    }
  }
}

export interface SessionApi {
  state: SessionState;
  /** The design shown in the stage, or null in the gallery and kit views. */
  activeDesignId: string | null;
  openDesign(id: string): void;
  closeDesign(id: string): void;
  showGallery(): void;
  openKit(kit: KitPreview): void;
  closeKit(): void;
  setMode(mode: StageMode): void;
  setViewport(viewport: ViewportId): void;
  setZoom(zoom: Zoom): void;
  toggleFullscreen(): void;
  setSidePanel(id: string | null): void;
  setCreateOpen(open: boolean): void;
  /** Move an open tab left (negative) or right (positive). */
  moveTab(id: string, delta: number): void;
  /** Activate the next (1) or previous (-1) open design tab, wrapping around. */
  cycleTab(delta: number): void;
  setSlide(slide: number): void;
  setPresenting(presenting: boolean): void;
  setNotesOpen(open: boolean): void;
  viewRevision(view: RevisionView): void;
  closeRevision(): void;
  setBreakpoints(on: boolean): void;
  /** Compare these designs side by side (two or more), or null to stop. */
  setCompare(ids: readonly string[] | null): void;
  prune(ids: readonly string[]): void;
}

/**
 * View state per studio scope. The host can remount a panel when a rotation or resize moves it
 * between its phone and desktop shells; the open tabs, view and side panel come back.
 */
const remembered = new Map<string, SessionState>();
const REMEMBERED_MAX = 50;

export function forgetSessions(): void {
  remembered.clear();
}

export function useSession(key?: string): SessionApi {
  const [state, dispatch] = useReducer(
    sessionReducer,
    key,
    (scope) => (scope ? remembered.get(scope) : undefined) ?? initialSession,
  );
  useEffect(() => {
    if (!key) return;
    if (!remembered.has(key) && remembered.size >= REMEMBERED_MAX) {
      const oldest = remembered.keys().next().value;
      if (oldest !== undefined) remembered.delete(oldest);
    }
    remembered.set(key, state);
  }, [key, state]);
  return useMemo<SessionApi>(
    () => ({
      state,
      activeDesignId: state.active.kind === "design" ? state.active.id : null,
      openDesign: (id) => dispatch({ type: "openDesign", id }),
      closeDesign: (id) => dispatch({ type: "closeDesign", id }),
      showGallery: () => dispatch({ type: "showGallery" }),
      openKit: (kit) => dispatch({ type: "openKit", kit }),
      closeKit: () => dispatch({ type: "closeKit" }),
      setMode: (mode) => dispatch({ type: "setMode", mode }),
      setViewport: (viewport) => dispatch({ type: "setViewport", viewport }),
      setZoom: (zoom) => dispatch({ type: "setZoom", zoom }),
      toggleFullscreen: () => dispatch({ type: "toggleFullscreen" }),
      setSidePanel: (id) => dispatch({ type: "setSidePanel", id }),
      setCreateOpen: (open) => dispatch({ type: "setCreateOpen", open }),
      moveTab: (id, delta) => dispatch({ type: "moveTab", id, delta }),
      cycleTab: (delta) => dispatch({ type: "cycleTab", delta }),
      setSlide: (slide) => dispatch({ type: "setSlide", slide }),
      setPresenting: (presenting) => dispatch({ type: "setPresenting", presenting }),
      setNotesOpen: (open) => dispatch({ type: "setNotesOpen", open }),
      viewRevision: (view) => dispatch({ type: "viewRevision", view }),
      closeRevision: () => dispatch({ type: "closeRevision" }),
      setBreakpoints: (on) => dispatch({ type: "setBreakpoints", on }),
      setCompare: (ids) => dispatch({ type: "setCompare", ids }),
      prune: (ids) => dispatch({ type: "prune", ids }),
    }),
    [state],
  );
}
