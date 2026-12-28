import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { useCodesignStore } from "../upstream/apps/desktop/src/renderer/src/store";
import { sendAllComments, sendDesignRequest } from "./workspace-brief";
import { ambleText } from "./text";

/** Adds files the person picks to the open design, as a drop on the preview does. */
async function addFiles(): Promise<void> {
  const { currentDesignId, pushToast } = useCodesignStore.getState();
  if (!currentDesignId) return;
  try {
    const api = __amble.api as { addFiles(designId: string): Promise<number> };
    const added = await api.addFiles(currentDesignId);
    if (added) pushToast({ variant: "success", title: ambleText("filesAdded") });
  } catch (cause) {
    pushToast({ variant: "error", title: cause instanceof Error ? cause.message : String(cause) });
  }
}

/** Writes the open design into the project folder, or reads the edited files back. */
async function projectFiles(action: "save" | "load"): Promise<void> {
  const { currentDesignId, pushToast } = useCodesignStore.getState();
  if (!currentDesignId) return;
  try {
    const api = __amble.api as {
      project: Record<typeof action, (designId: string) => Promise<{ folder: string }>>;
    };
    const { folder } = await api.project[action](currentDesignId);
    pushToast({
      variant: "success",
      title: `${ambleText(action === "save" ? "projectSaved" : "projectLoaded")} ${folder}`,
    });
  } catch (cause) {
    pushToast({ variant: "error", title: cause instanceof Error ? cause.message : String(cause) });
  }
}

type InspectorAction = (() => void) | null;
const InspectorContext = createContext<{
  expandInspector: InspectorAction;
  setExpandInspector: Dispatch<SetStateAction<InspectorAction>>;
} | null>(null);

export function PreviewInspectorActions({ children }: { children: ReactNode }) {
  const [expandInspector, setExpandInspector] = useState<InspectorAction>(null);
  const value = useMemo(() => ({ expandInspector, setExpandInspector }), [expandInspector]);
  return <InspectorContext.Provider value={value}>{children}</InspectorContext.Provider>;
}

export function usePreviewInspector() {
  const [collapsed, setCollapsed] = useState(true);
  const register = useContext(InspectorContext)?.setExpandInspector;
  useEffect(() => {
    if (!register) return;
    register(() => () => setCollapsed(false));
    return () => register(null);
  }, [register]);
  return [collapsed, setCollapsed] as const;
}

export function PreviewActions({ children }: { children: ReactNode }) {
  const expandInspector = useContext(InspectorContext)?.expandInspector;
  const designId = useCodesignStore((state) => state.currentDesignId);
  const hasDesign = designId !== null;
  const pending = useCodesignStore(
    (state) =>
      state.comments.filter(
        (comment) =>
          comment.designId === state.currentDesignId &&
          comment.kind === "edit" &&
          comment.status === "pending",
      ).length,
  );
  const [sending, setSending] = useState(false);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  // An agent adding or resolving a comment moves no design revision, so the count is read again.
  useEffect(() => {
    if (!designId) return;
    const refresh = () => void useCodesignStore.getState().loadCommentsForCurrentDesign();
    refresh();
    const timer = setInterval(refresh, 8000);
    return () => clearInterval(timer);
  }, [designId]);

  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [open]);

  return (
    <div
      ref={root}
      className="amble-design-actions"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }}
    >
      {pending ? (
        <button
          type="button"
          className="amble-design-send-all codesign-preview-control"
          disabled={sending}
          onClick={() => {
            setSending(true);
            void sendAllComments().finally(() => setSending(false));
          }}
        >
          {ambleText("sendAllComments")} ({pending})
        </button>
      ) : null}
      <button
        ref={trigger}
        type="button"
        className="amble-design-more codesign-preview-control"
        aria-label="More preview actions"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true">⋯</span>
      </button>
      <div
        id={id}
        className="amble-design-action-list"
        data-open={open}
        onClick={(event) => {
          if (!open || !(event.target instanceof Element)) return;
          const button = event.target.closest("button");
          if (button && !button.hasAttribute("aria-haspopup")) {
            setOpen(false);
            trigger.current?.focus();
          }
        }}
      >
        {expandInspector ? (
          <button
            type="button"
            className="amble-design-inspector-action codesign-preview-control"
            onClick={expandInspector}
          >
            Inspector
          </button>
        ) : null}
        {hasDesign ? (
          <>
            <button type="button" className="codesign-preview-control" onClick={() => void addFiles()}>
              {ambleText("addFiles")}
            </button>
            <button type="button" className="codesign-preview-control" onClick={() => void projectFiles("save")}>
              {ambleText("projectSave")}
            </button>
            <button type="button" className="codesign-preview-control" onClick={() => void projectFiles("load")}>
              {ambleText("projectLoad")}
            </button>
            <button
              type="button"
              className="codesign-preview-control"
              onClick={() => void sendDesignRequest()}
            >
              {ambleText("sendToChat")}
            </button>
          </>
        ) : null}
        {children}
      </div>
    </div>
  );
}
