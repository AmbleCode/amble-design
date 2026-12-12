// Upstream binds its shortcuts to the whole window. Inside Amble they must not fire unless the
// focus is in the design interface.
import { useEffect } from "react";

export interface KeyBinding {
  combo: string;
  handler: (event: KeyboardEvent) => void;
  preventDefault?: boolean;
}

export function useKeyboard(bindings: KeyBinding[]): void {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const root = document.querySelector(".codesign-root");
      if (!root || !root.contains(event.target as Node)) return;
      for (const binding of bindings) {
        const parts = binding.combo.toLowerCase().split("+");
        if (parts.includes("mod") !== (event.metaKey || event.ctrlKey)) continue;
        if (parts.includes("shift") !== event.shiftKey || parts.includes("alt") !== event.altKey) {
          continue;
        }
        if (event.key.toLowerCase() !== parts[parts.length - 1]) continue;
        if (binding.preventDefault !== false) event.preventDefault();
        event.stopPropagation();
        binding.handler(event);
        return;
      }
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [bindings]);
}
