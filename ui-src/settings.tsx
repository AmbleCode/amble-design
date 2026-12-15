/** The local part of upstream's Settings: what was remembered, and what went wrong. */
import { useEffect, useState } from "react";
import { DiagnosticsPanel } from "../upstream/apps/desktop/src/renderer/src/components/settings/DiagnosticsPanel";
import { useCodesignStore } from "../upstream/apps/desktop/src/renderer/src/store";
import { ambleText } from "./text";

type Kind = "workspace" | "user";
interface Memory {
  get(): Promise<Record<Kind, string>>;
  save(kind: Kind, content: string): Promise<Record<Kind, string>>;
}

const memory = () => (__amble.api as { memory: Memory }).memory;

const button =
  "h-8 px-3 rounded-full border border-[var(--color-border)] text-[var(--text-sm)] " +
  "text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)]";

function Note({ kind, label, initial }: { kind: Kind; label: string; initial: string }) {
  const [text, setText] = useState(initial);
  async function save(next: string) {
    const { pushToast } = useCodesignStore.getState();
    try {
      const saved = await memory().save(kind, next);
      setText(saved[kind]);
      pushToast({ variant: "success", title: ambleText("memorySaved") });
    } catch (cause) {
      pushToast({ variant: "error", title: cause instanceof Error ? cause.message : String(cause) });
    }
  }
  return (
    <label className="flex flex-col gap-2 text-[var(--text-sm)]">
      <span className="font-semibold">{label}</span>
      <textarea
        aria-label={label}
        value={text}
        maxLength={20000}
        rows={6}
        onChange={(event) => setText(event.target.value)}
        className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 font-mono text-[var(--text-xs)]"
      />
      <span className="flex gap-2">
        <button type="button" className={button} onClick={() => void save(text)}>
          {ambleText("memorySave")}
        </button>
        <button type="button" className={button} onClick={() => void save("")}>
          {ambleText("memoryClear")}
        </button>
      </span>
    </label>
  );
}

export function Settings() {
  const [notes, setNotes] = useState<Record<Kind, string> | null>(null);
  useEffect(() => {
    void memory()
      .get()
      .then(setNotes)
      .catch(() => setNotes({ workspace: "", user: "" }));
  }, []);
  return (
    <div className="h-full overflow-auto p-[var(--space-8)]">
      <p className="text-[var(--text-sm)] text-[var(--color-text-secondary)]">
        {ambleText("settingsHint")}
      </p>
      <section className="mt-6 flex max-w-[46rem] flex-col gap-4">
        <h2 className="text-[var(--text-lg)] font-semibold">{ambleText("memoryTitle")}</h2>
        <p className="text-[var(--text-xs)] text-[var(--color-text-muted)]">
          {ambleText("memoryHint")}
        </p>
        {notes ? (
          <>
            <Note kind="workspace" label={ambleText("memoryWorkspace")} initial={notes.workspace} />
            <Note kind="user" label={ambleText("memoryUser")} initial={notes.user} />
          </>
        ) : null}
      </section>
      <section className="mt-8">
        <DiagnosticsPanel />
      </section>
    </div>
  );
}
