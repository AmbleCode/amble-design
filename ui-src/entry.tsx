import { initI18n } from "@open-codesign/i18n";
import { StrictMode, useEffect, useState } from "react";
import { App } from "../upstream/apps/desktop/src/renderer/src/App";
import { useCodesignStore } from "../upstream/apps/desktop/src/renderer/src/store";
import { sendDesignRequest } from "./workspace-brief";
import { PreviewInspectorActions } from "./preview-actions";
import styles from "codesign:styles";

export { styles };

/** The language the bridge reports for this computer. */
function codesignLanguage(): Promise<string> {
  return (__amble.api as { locale: { getCurrent(): Promise<string> } }).locale.getCurrent();
}

/** Shows what Amble's design tools left behind: a new design, or a changed list. */
async function reload(designId: string | null): Promise<void> {
  const store = useCodesignStore.getState();
  await store.loadDesigns();
  const next = useCodesignStore.getState();
  if (designId && designId !== next.currentDesignId) {
    if (next.designs.some((design) => design.id === designId)) await next.switchDesign(designId);
  }
  // Comments an agent resolved, or added with Amble's tools, change the count on the button.
  await useCodesignStore.getState().loadCommentsForCurrentDesign();
}

export function CodesignApp() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    useCodesignStore.setState({
      sendPrompt: async (input) => {
        // Kept so the error screen's Retry has something to send again.
        useCodesignStore.setState({ lastPromptInput: input });
        await sendDesignRequest(input.prompt);
      },
    });
    __amble.ready((designId) => void reload(designId).catch(() => {}));
    void codesignLanguage()
      .then(initI18n)
      .then(() => setReady(true));
  }, []);
  return ready ? (
    <StrictMode>
      <PreviewInspectorActions>
        <App />
      </PreviewInspectorActions>
    </StrictMode>
  ) : null;
}
