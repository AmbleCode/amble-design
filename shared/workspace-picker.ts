export interface WorkspaceChoice {
  id: string;
  projectId: string | null;
  name: string | null;
  projectDisplayName?: string | null;
  archivingAt?: string | null;
}

export function selectableWorkspaces<T extends WorkspaceChoice>(entries: readonly T[]): T[] {
  return entries.filter((entry) => !entry.archivingAt);
}

export function matchWorkspaces<T extends WorkspaceChoice>(
  entries: readonly T[],
  query: string,
): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...entries];
  return entries.filter((entry) =>
    `${entry.name ?? ""} ${entry.id} ${entry.projectId ?? ""}`.toLowerCase().includes(needle),
  );
}

/** A requested workspace wins, then the remembered one, then the first active one. */
export function pickInitialWorkspace<T extends WorkspaceChoice>(
  entries: readonly T[],
  requested: string | null,
  remembered: string | null,
): T | null {
  const usable = selectableWorkspaces(entries);
  const wanted = requested ?? remembered;
  if (wanted) {
    const found = usable.find((entry) => entry.id === wanted);
    if (found) return found;
  }
  return usable[0] ?? null;
}
