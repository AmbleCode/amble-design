import { initI18n } from "@open-codesign/i18n";
import { StrictMode, useEffect, useState } from "react";
import { App } from "../upstream/apps/desktop/src/renderer/src/App";
import { useCodesignStore } from "../upstream/apps/desktop/src/renderer/src/store";
import { sendToAgent } from "./amble-chat";
import styles from "codesign:styles";

export { styles };

/** Upstream's generation actions go to the chosen Amble agent instead of its own model loop. */
function routeGenerationToAmble(): void {
  useCodesignStore.setState({
    sendPrompt: async ({ prompt }: { prompt: string }) => {
      const state = useCodesignStore.getState();
      const pending = state.comments.filter(
        (comment) => comment.kind === "edit" && comment.status === "pending",
      );
      const notes = pending.length
        ? "\n\nAddress these review comments, then resolve each one:\n" +
          pending.map((comment) => `- ${comment.selector}: ${comment.text}`).join("\n")
        : "";
      const text = `${prompt}${notes}`.trim();
      if (!text) return;
      try {
        await sendToAgent(text);
      } catch (cause) {
        useCodesignStore.getState().pushToast({
          variant: "error",
          title: cause instanceof Error ? cause.message : String(cause),
        });
      }
    },
  } as never);
}

/** The language the bridge reports for this computer. */
async function codesignLanguage(): Promise<string | undefined> {
  const host = globalThis as unknown as {
    codesign?: { locale: { getCurrent(): Promise<string> } };
  };
  return host.codesign?.locale.getCurrent();
}

export function CodesignApp() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    routeGenerationToAmble();
    void codesignLanguage()
      .then(initI18n)
      .then(() => setReady(true));
  }, []);
  return ready ? (
    <StrictMode>
      <App />
    </StrictMode>
  ) : null;
}
