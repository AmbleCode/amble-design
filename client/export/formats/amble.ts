import { copyText } from "@amble/plugin/client/react-native";
import { ambleExportPrompt } from "../../../shared/amble-export-prompt";
import { t } from "../../i18n";
import type { ExportFormat } from "../registry";

/**
 * Sends an agent to this design through the workspace chat box, or the clipboard where there is
 * none. Nothing is downloaded, so it needs no DOM and is offered on every client.
 */
export const ambleExportFormat: ExportFormat = {
  id: "lyre",
  label: () => t("export.lyre"),
  hint: () => t("export.lyre.hint"),
  order: 5,
  available: () => true,
  async run({ artifact, scope, notify, send }) {
    const prompt = ambleExportPrompt({
      title: artifact.title,
      artifactId: artifact.id,
      kind: artifact.kind,
      revision: artifact.revision,
      projectId: scope.projectId,
      workspaceId: scope.workspaceId,
    });
    let how = "copied";
    try {
      if (send) how = await send(prompt);
      else await copyText(prompt);
    } catch {
      notify(t("export.lyre.unavailable"));
      return;
    }
    notify(t(how === "sent" ? "chat.sent" : "export.lyre.copied"));
  },
};
