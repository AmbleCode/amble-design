import { useState } from "react";
import { useUi } from "./ui-context";

/** Query the browser's focus-visible state without installing a global keyboard listener. */
export function useFocusVisible() {
  const { platform } = useUi();
  const [focusVisible, setFocusVisible] = useState(false);
  return {
    focusVisible,
    focusProps:
      platform === "web"
        ? {
            onFocus(event: { target: unknown }) {
              const target = event.target as { matches?(selector: string): boolean } | null;
              setFocusVisible(target?.matches?.(":focus-visible") ?? false);
            },
            onBlur() {
              setFocusVisible(false);
            },
          }
        : {},
  };
}
