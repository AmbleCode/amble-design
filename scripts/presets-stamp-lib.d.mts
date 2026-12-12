export interface StampChange {
  kind: string;
  id: string;
  from: string;
  to: string;
  bytes: number;
}
export interface StampResult {
  changes: StampChange[];
  counts: Record<string, number>;
  stale: boolean;
  wrote: boolean;
}
export const PRESET_SCHEMA: string;
export const PRESET_KINDS: string[];
export const PROVENANCE_KEYS: Record<string, string>;
export function formatProvenance(value: unknown): string;
export function stampPresets(options: {
  presetsDir: string;
  check?: boolean;
  write?: boolean;
}): Promise<StampResult>;
