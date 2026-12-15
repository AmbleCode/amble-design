/** The local part of upstream's Settings: what was remembered, and what went wrong. */
import { useEffect, useState } from "react";
import { DiagnosticsPanel } from "../upstream/apps/desktop/src/renderer/src/components/settings/DiagnosticsPanel";
import { useCodesignStore } from "../upstream/apps/desktop/src/renderer/src/store";
import { ambleText } from "./text";

type Kind = "workspace" | "user";
interface Linked {
  folder: string;
  summary: string;
  sourceFiles: string[];
}
interface Project {
  link(folder: string): Promise<Linked>;
  unlink(): Promise<unknown>;
}
interface Memory {
  get(): Promise<Record<Kind, string> & { designSystem: Linked | null }>;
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

/** Upstream's "link a design system repo", for the folder this workspace already is. */
function ProjectStyles({ initial }: { initial: Linked | null }) {
  const [linked, setLinked] = useState(initial);
  const [folder, setFolder] = useState("");
  const project = () => (__amble.api as { project: Project }).project;
  async function run(work: () => Promise<Linked | null>) {
    try {
      setLinked(await work());
    } catch (cause) {
      useCodesignStore.getState().pushToast({
        variant: "error",
        title: cause instanceof Error ? cause.message : String(cause),
      });
    }
  }
  return (
    <section className="mt-8 flex max-w-[46rem] flex-col gap-3 text-[var(--text-sm)]">
      <h2 className="text-[var(--text-lg)] font-semibold">{ambleText("stylesTitle")}</h2>
      <p className="text-[var(--text-xs)] text-[var(--color-text-muted)]">
        {ambleText("stylesHint")}
      </p>
      <span className="flex gap-2">
        <input
          aria-label={ambleText("stylesFolder")}
          placeholder={ambleText("stylesFolder")}
          value={folder}
          onChange={(event) => setFolder(event.target.value)}
          className="h-8 min-w-0 flex-1 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3"
        />
        <button type="button" className={button} onClick={() => void run(() => project().link(folder.trim()))}>
          {ambleText("stylesLink")}
        </button>
        {linked ? (
          <button
            type="button"
            className={button}
            onClick={() => void run(() => project().unlink().then(() => null))}
          >
            {ambleText("memoryClear")}
          </button>
        ) : null}
      </span>
      {linked ? (
        <div data-testid="linked-design-system">
          <p>{linked.summary}</p>
          <p className="font-mono text-[var(--text-xs)] text-[var(--color-text-muted)]">
            {linked.sourceFiles.join(", ")}
          </p>
        </div>
      ) : null}
    </section>
  );
}

export function Settings() {
  const [notes, setNotes] = useState<(Record<Kind, string> & { designSystem: Linked | null }) | null>(
    null,
  );
  useEffect(() => {
    void memory()
      .get()
      .then(setNotes)
      .catch(() => setNotes({ workspace: "", user: "", designSystem: null }));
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
      {notes ? <ProjectStyles initial={notes.designSystem} /> : null}
      <section className="mt-8">
        <DiagnosticsPanel />
      </section>
    </div>
  );
}
