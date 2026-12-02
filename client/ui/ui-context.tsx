import type { PluginTheme } from "@amble/plugin";
import { createContext, useContext } from "react";
import type { StudioStyles } from "./styles";

/** Theme, styles and layout flags every studio component needs. */
export interface UiContextValue {
  theme: PluginTheme;
  styles: StudioStyles;
  /** Phone arrangement: the studio or its window is narrow. */
  compact: boolean;
  /** The studio is low (a phone held sideways), so chrome tightens. */
  short?: boolean;
  /** The primary pointer is a finger, at any width. */
  touch?: boolean;
  platform: "ios" | "android" | "web";
}

export const UiContext = createContext<UiContextValue | null>(null);

export function useUi(): UiContextValue {
  const value = useContext(UiContext);
  if (!value) throw new Error("LYRE_DESIGN_UI_CONTEXT_MISSING");
  return value;
}
