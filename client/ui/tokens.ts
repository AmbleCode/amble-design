/** Geometry shared by every studio surface. Colours always come from the host PluginTheme. */
// Radius, space, text and control-size scales. Portions Copyright (c) 2026 OpenCoworkAI
// Contributors (MIT; see ../../LICENSE-open-codesign). Colours come from the host theme.
// Amble keeps 6 for controls, then follows a tighter 4/8/12/16 scale.
export const RADIUS = { sm: 6, md: 8, lg: 12, xl: 16, pill: 999 } as const;
export const SPACE = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
export const FONT = {
  caption: 11,
  body: 13,
  label: 12,
  title: 15,
  heading: 18,
  display: 22,
  eyebrow: 10,
} as const;
/** Desktop controls start at 32px; compact controls grow to the 44px touch target. */
export const CONTROL = { xs: 32, sm: 32, md: 40, topbar: 48, tabText: 12, touch: 44 } as const;

/** Desk and chrome are flat; surface colour supplies depth. Cards rest on a hairline shadow and floating layers cast a soft one. */
export const ELEVATION = {
  desk: {
    shadowColor: "#000",
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
  },
  chrome: {
    shadowColor: "#000",
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
  },
  /** A resting card or raised segment: the small shadow. */
  raised: {
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  /** Menus, the toolbar pill and toasts: a wide, soft shadow. */
  float: {
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
} as const;

export const LAYOUT = {
  sidePanelWidth: 340,
  /** Below this stage width the side panel becomes an overlay drawer instead of a column. */
  minStageWidth: 480,
  railWidth: 248,
  toolbarInset: 8,
  compactSheetRatio: 0.5,
  galleryCardMinWidth: 220,
  thumbnailAspect: 0.66,
  /** Size the thumbnail iframe lays the design out at before it is scaled down. */
  thumbnailViewport: { width: 1280, height: 840 },
} as const;
