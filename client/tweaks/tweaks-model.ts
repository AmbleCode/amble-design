import {
  mergeTweakValues,
  type TweakControl,
  type TweakParse,
  type TweakValue,
  type TweakValues,
} from "../../shared/tweaks";

/** The declared controls with the person's unsaved edits applied on top. */
export function withEdits(
  controls: readonly TweakControl[],
  edits: Readonly<Record<string, TweakValue>>,
): TweakControl[] {
  return controls.map((control) =>
    Object.prototype.hasOwnProperty.call(edits, control.key)
      ? ({ ...control, value: edits[control.key] } as TweakControl)
      : control,
  );
}

/** Only the keys whose value differs from what is stored. */
export function changedValues(
  controls: readonly TweakControl[],
  edits: Readonly<Record<string, TweakValue>>,
): TweakValues {
  const changed: TweakValues = {};
  for (const control of controls) {
    if (!Object.prototype.hasOwnProperty.call(edits, control.key)) continue;
    if (edits[control.key] !== control.value) changed[control.key] = edits[control.key];
  }
  return changed;
}

/** Every key and value to show in the preview: the stored values with the edits on top. */
export function liveValues(
  parse: Extract<TweakParse, { status: "ok" }>,
  edits: Readonly<Record<string, TweakValue>>,
): TweakValues {
  const merged = mergeTweakValues(parse, edits);
  // An edit the schema rejects (for example a half-typed colour) is not sent to the preview.
  if (merged.ok) return merged.values;
  const accepted: TweakValues = { ...parse.values };
  for (const [key, value] of Object.entries(edits)) {
    const single = mergeTweakValues(parse, { [key]: value });
    if (single.ok) accepted[key] = value;
  }
  return accepted;
}

/** `12` with unit `px` reads "12px"; no unit reads "12". */
export function formatNumber(value: number, unit: string): string {
  const rounded = Math.round(value * 1000) / 1000;
  return `${rounded}${unit}`;
}
