/** What upstream's Report button opens: the error to read and copy. Nothing is sent anywhere. */
import { useState } from "react";
import { useCodesignStore } from "../upstream/apps/desktop/src/renderer/src/store";
import { ambleText } from "./text";

const button =
  "h-8 px-3 rounded-full border border-[var(--color-border)] text-[var(--text-sm)] " +
  "hover:bg-[var(--color-surface-hover)]";

export function ReportEventDialog({
  localId,
  onClose,
}: {
  localId: string | null;
  onClose: () => void;
}) {
  const error = useCodesignStore((state) =>
    state.reportableErrors.find((entry) => entry.localId === localId),
  );
  const [copied, setCopied] = useState(false);
  if (!error) return null;
  const details = [`${error.code} (${error.scope})`, error.message, error.stack ?? ""]
    .filter(Boolean)
    .join("\n");
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div
        role="dialog"
        aria-label={ambleText("errorTitle")}
        className="flex max-h-full w-full max-w-[34rem] flex-col gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
      >
        <h2 className="text-[var(--text-sm)] font-semibold">{ambleText("errorTitle")}</h2>
        <pre className="max-h-[20rem] overflow-auto whitespace-pre-wrap text-[var(--text-xs)]">
          {details}
        </pre>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className={button}
            onClick={() => void navigator.clipboard.writeText(details).then(() => setCopied(true))}
          >
            {copied ? ambleText("errorCopied") : ambleText("errorCopy")}
          </button>
          <button
            type="button"
            className={button}
            onClick={() => {
              setCopied(false);
              onClose();
            }}
          >
            {ambleText("errorClose")}
          </button>
        </div>
      </div>
    </div>
  );
}
