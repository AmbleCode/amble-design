import { createElement } from "react";

/**
 * Native range and colour inputs for the tweak controls. React Native has no slider or colour
 * picker, and the tweaks panel only renders on the web client (it shows a notice elsewhere), so
 * these render real DOM inputs through react-native-web. Props are passed as a plain record so the
 * package does not need DOM typings.
 */
interface ChangeEventLike {
  target: { value: string };
}

export function RangeInput({
  label,
  value,
  min,
  max,
  step,
  accent,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  accent: string;
  onChange(value: number): void;
}) {
  return createElement("input", {
    type: "range",
    "aria-label": label,
    value,
    min,
    max,
    step,
    onChange: (event: ChangeEventLike) => {
      const next = Number(event.target.value);
      if (Number.isFinite(next)) onChange(next);
    },
    style: { width: "100%", margin: 0, accentColor: accent, cursor: "pointer" },
  } as Record<string, unknown>);
}

export function ColorInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
}) {
  // <input type="color"> only accepts #rrggbb; other colour syntaxes edit through the text field.
  const hex = /^#[0-9a-f]{6}$/iu.test(value) ? value : "#000000";
  return createElement("input", {
    type: "color",
    "aria-label": label,
    value: hex,
    onChange: (event: ChangeEventLike) => onChange(event.target.value),
    style: {
      width: 36,
      height: 30,
      padding: 0,
      border: 0,
      background: "transparent",
      cursor: "pointer",
    },
  } as Record<string, unknown>);
}
