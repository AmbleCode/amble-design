import { t } from "../i18n";
import { useStudio, type StudioApi } from "../state/studio-context";
import { Menu, type MenuEntry } from "../ui/controls";
import { exportCapabilitiesFor, useExportCapabilities } from "./capabilities";
import { exportViewport } from "./export-model";
import { availableExportFormats, type ExportContext } from "./registry";

/** One menu entry per export format that works on this platform. Also feeds the compact menu. */
export function exportEntries(studio: StudioApi): MenuEntry[] {
  const { document } = studio.data;
  const capabilities = exportCapabilitiesFor(studio.host.id);
  return availableExportFormats(studio.platform, capabilities).map((format) => ({
    id: `export-${format.id}`,
    label: format.label(),
    hint: format.hint?.({ browser: capabilities.browser }),
    disabled: !document,
    onPress: () => {
      if (!document) return;
      const { renderDesign, renderPptx, buildDocument } = capabilities;
      const context: ExportContext = {
        artifact: document.artifact,
        scope: studio.data.scope,
        html: studio.draft.value || document.html,
        buildDocument: buildDocument
          ? (format) =>
              buildDocument({
                artifactId: document.artifact.id,
                format,
                source: studio.draft.value || document.html,
              })
          : undefined,
        platform: studio.platform,
        notify: studio.actions.setNotice,
        send: studio.handoff,
        renderBrowser: capabilities.browser,
        renderPptxOnServer: renderPptx
          ? () => renderPptx({ artifactId: document.artifact.id })
          : undefined,
        renderOnServer: renderDesign
          ? (renderFormat) =>
              renderDesign({
                artifactId: document.artifact.id,
                format: renderFormat,
                viewport: exportViewport(studio.session.state.viewport, document.artifact.kind),
              })
          : undefined,
      };
      void Promise.resolve(format.run(context)).catch((cause: unknown) =>
        studio.actions.setNotice(cause instanceof Error ? cause.message : String(cause)),
      );
    },
  }));
}

export function ExportMenu() {
  const studio = useStudio();
  // Subscribing makes the menu pick up the host's render capability when the probe answers.
  useExportCapabilities(studio.host.id);
  const entries = exportEntries(studio);
  if (entries.length === 0) return null;
  return (
    <Menu tone="toolbar" glyph="⤓" label={t("toolbar.export")} entries={entries} align="right" />
  );
}
