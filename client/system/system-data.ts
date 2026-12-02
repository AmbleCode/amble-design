import { useQuery } from "@tanstack/react-query";
import { useStudio } from "../state/studio-context";

const STALE_MS = 10 * 60_000;

/**
 * One file of a design system, read through get_design_preset. With `path` null it reads the
 * default file (DESIGN.md), whose reply also carries the preset's full file list.
 */
export function useSystemFile(systemId: string | null, path: string | null, enabled = true) {
  const { data, host } = useStudio();
  return useQuery({
    queryKey: ["amble-design-system-file", host.id, systemId, path],
    enabled: enabled && Boolean(systemId),
    staleTime: STALE_MS,
    queryFn: () =>
      data.getPreset({
        ...data.scope,
        kind: "system",
        id: systemId!,
        ...(path ? { path } : {}),
      }),
  });
}
