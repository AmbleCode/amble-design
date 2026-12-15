import { useRpc } from "@amble/plugin/client";
import { useEffect, useRef } from "react";
import {
  exportDesign,
  exportDesignDocument,
  exportDesignPptx,
  getExportCapabilities,
} from "../../shared/actions/stream-d";
import { useStudio } from "../state/studio-context";
import {
  NO_EXPORT_CAPABILITIES,
  setExportCapabilities,
  type ExportCapabilities,
} from "./capabilities";

/**
 * Renders nothing. Asks the host once whether a local browser can render PNG and PDF files and
 * publishes the answer, so the Export menu only lists formats that can work. A host running an
 * older copy of the add-on has no such RPC; the probe then leaves the server formats hidden.
 */
export function ExportProbe() {
  const { host, data, platform } = useStudio();
  const probe = useRpc(getExportCapabilities);
  const render = useRpc(exportDesign);
  const renderPptx = useRpc(exportDesignPptx);
  const build = useRpc(exportDesignDocument);
  const buildRef = useRef(build);
  buildRef.current = build;
  const renderRef = useRef(render);
  renderRef.current = render;
  const pptxRef = useRef(renderPptx);
  pptxRef.current = renderPptx;
  const { projectId, workspaceId } = data.scope;

  useEffect(() => {
    if (platform !== "web") return;
    let cancelled = false;
    probe({ projectId, workspaceId })
      .then((result) => {
        if (cancelled) return undefined;
        const buildDocument: ExportCapabilities["buildDocument"] = (request) =>
          buildRef.current({ projectId, workspaceId, ...request });
        setExportCapabilities(
          host.id,
          result.render
            ? {
                render: true,
                browser: result.browser,
                renderDesign: (request) =>
                  renderRef.current({ projectId, workspaceId, ...request }),
                renderPptx: result.formats.includes("pptx")
                  ? (request) => pptxRef.current({ projectId, workspaceId, ...request })
                  : undefined,
                buildDocument,
              }
            : { ...NO_EXPORT_CAPABILITIES, buildDocument },
        );
        return undefined;
      })
      .catch(() => {
        if (!cancelled) setExportCapabilities(host.id, NO_EXPORT_CAPABILITIES);
        return undefined;
      });
    return () => {
      cancelled = true;
    };
    // `probe` is a new function each render in some hosts; the inputs below are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host.id, projectId, workspaceId, platform]);

  return null;
}
