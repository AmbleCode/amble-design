import { copyText } from "@amble/plugin/client/react-native";
import { ambleExportPrompt } from "../../../shared/amble-export-prompt";
import { t } from "../../i18n";
import type { ExportFormat } from "../registry";

/**
 * Copies a prompt that sends an agent to this design. Nothing is downloaded, so it needs no DOM
 * and is offered on every client; only the clipboard is used.
 */
export const ambleExportFormat: ExportFormat = {
  id: "lyre",
  label: () => t("export.lyre"),
  hint: () => t("export.lyre.hint"),
  order: 5,
  available: () => true,
  async run({ artifact, scope, notify }) {
    const prompt = ambleExportPrompt({
      title: artifact.title,
      artifactId: artifact.id,
      kind: artifact.kind,
      revision: artifact.revision,
      projectId: scope.projectId,
      workspaceId: scope.workspaceId,
    });
    try {
      await copyText(prompt);
    } catch {
      notify(t("export.lyre.unavailable"));
      return;
    }
    notify(t("export.lyre.copied"));
  },
};
