/**
 * Unsaved source handling. A draft remembers the document HTML it started from (`base`) so a
 * later change to the stored document can be told apart from the person's own edits.
 */
export interface DraftState {
  /** What the source editor shows and the preview renders. */
  value: string;
  /** The stored HTML the draft was last reconciled with. */
  base: string;
  /** Stored HTML that changed underneath an unsaved draft. Null when nothing is waiting. */
  incoming: string | null;
}

/** The part of a draft that survives closing and reopening the panel. */
export interface StoredDraft {
  value: string;
  base: string;
}

/** Unsaved source survives closing and reopening the panel for the same artifact. */
const stored = new Map<string, StoredDraft>();

export const draftStore = {
  get: (key: string): StoredDraft | null => stored.get(key) ?? null,
  set: (key: string, draft: StoredDraft): void => {
    stored.set(key, { value: draft.value, base: draft.base });
  },
  delete: (key: string): void => {
    stored.delete(key);
  },
  clear: (): void => stored.clear(),
};

export function draftKey(
  hostId: string,
  projectId: string,
  workspaceId: string,
  artifactId: string,
): string {
  return `${hostId}|${projectId}|${workspaceId}|${artifactId}`;
}

export function cleanDraft(html: string): DraftState {
  return { value: html, base: html, incoming: null };
}

/**
 * Fold a freshly read document into a draft.
 *
 * - No draft, or a clean one: follow the document.
 * - A dirty draft and an unchanged document: nothing to do.
 * - A dirty draft that already equals the new document: converged, so the draft is now clean.
 * - A dirty draft and a different document: keep the draft and surface the new HTML as `incoming`.
 */
export function reconcileDraft(
  state: StoredDraft | DraftState | null,
  documentHtml: string,
): DraftState {
  if (!state) return cleanDraft(documentHtml);
  if (state.value === state.base) return cleanDraft(documentHtml);
  if (documentHtml === state.base) return { value: state.value, base: state.base, incoming: null };
  if (documentHtml === state.value) return cleanDraft(documentHtml);
  return { value: state.value, base: state.base, incoming: documentHtml };
}

export function editDraft(state: DraftState, value: string): DraftState {
  return { ...state, value };
}

/** Take the incoming document and drop the person's edits. */
export function reloadDraft(state: DraftState): DraftState {
  return state.incoming === null ? state : cleanDraft(state.incoming);
}

/** Keep the person's edits; the incoming document becomes the new base they diverge from. */
export function keepDraft(state: DraftState): DraftState {
  return state.incoming === null
    ? state
    : { value: state.value, base: state.incoming, incoming: null };
}
