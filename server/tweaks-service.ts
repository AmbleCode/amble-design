import type { PluginHandlerContext } from "@amble/plugin/server";
import type { DesignState } from "../shared/design";
import {
  TWEAK_ERROR_CODE,
  mergeTweakValues,
  parseTweaks,
  replaceTweakValues,
  type TweakControl,
} from "../shared/tweaks";
import type { DesignScope, DesignService } from "./design-service";

export interface TweakReadResult {
  artifactId: string;
  revision: number;
  status: "none" | "invalid" | "ok";
  reason: string | null;
  tweaks: Array<{
    key: string;
    kind: TweakControl["kind"];
    label: string;
    value: string | number | boolean;
    min?: number;
    max?: number;
    step?: number;
    unit?: string;
    options?: string[];
  }>;
}

function describe(control: TweakControl): TweakReadResult["tweaks"][number] {
  const base = { key: control.key, kind: control.kind, label: control.label, value: control.value };
  if (control.kind === "number") {
    return {
      ...base,
      min: control.min,
      max: control.max,
      step: control.step,
      ...(control.unit ? { unit: control.unit } : {}),
    };
  }
  if (control.kind === "enum") return { ...base, options: control.options };
  return base;
}

/** Read the tweaks a stored design declares. A design without the marker is a normal answer. */
export async function readTweaks(
  service: Pick<DesignService, "read">,
  scope: DesignScope,
  context: PluginHandlerContext,
  artifactId: string,
): Promise<TweakReadResult> {
  const document = await service.read(scope, context, artifactId);
  const parsed = parseTweaks(document.html);
  const base = { artifactId, revision: document.artifact.revision };
  if (parsed.status === "none") return { ...base, status: "none", reason: null, tweaks: [] };
  if (parsed.status === "invalid") {
    return { ...base, status: "invalid", reason: parsed.reason, tweaks: [] };
  }
  return { ...base, status: "ok", reason: null, tweaks: parsed.controls.map(describe) };
}

/**
 * Write new tweak values into the design's EDITMODE block through the normal update path, so the
 * change is a revision in the shared undo history. Only declared keys may change, and each value
 * must fit its control. `expectedRevision` is the design snapshot revision, like every update.
 */
export async function patchTweaks(
  service: Pick<DesignService, "read" | "update">,
  scope: DesignScope,
  context: PluginHandlerContext,
  input: { artifactId: string; values: Record<string, unknown>; expectedRevision: number },
): Promise<DesignState> {
  const document = await service.read(scope, context, input.artifactId);
  const parsed = parseTweaks(document.html);
  if (parsed.status === "none") {
    throw new Error(`${TWEAK_ERROR_CODE}: This design declares no tweaks.`);
  }
  if (parsed.status === "invalid") throw new Error(`${TWEAK_ERROR_CODE}: ${parsed.reason}`);
  const merged = mergeTweakValues(parsed, input.values);
  if (!merged.ok) throw new Error(`${TWEAK_ERROR_CODE}: ${merged.error}`);
  const html = replaceTweakValues(document.html, merged.values);
  if (html === null) throw new Error(`${TWEAK_ERROR_CODE}: This design declares no tweaks.`);
  return service.update(scope, context, {
    artifactId: input.artifactId,
    html,
    expectedRevision: input.expectedRevision,
  });
}
