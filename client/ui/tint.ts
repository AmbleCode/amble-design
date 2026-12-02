/**
 * Colour mixing for derived tints. Open CoDesign builds its accent tint with CSS `color-mix`;
 * the host theme only provides 11 flat colours, so tints are computed here from those.
 */
interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseAlpha(raw: string | undefined): number {
  if (raw === undefined) return 1;
  return raw.endsWith("%") ? Number.parseFloat(raw) / 100 : Number.parseFloat(raw);
}

export function parseColor(input: string): Rgba | null {
  const value = input.trim();
  const hex = /^#([0-9a-f]{3,8})$/iu.exec(value);
  if (hex) {
    let digits = hex[1];
    if (digits.length === 3 || digits.length === 4) {
      digits = [...digits].map((digit) => digit + digit).join("");
    }
    if (digits.length !== 6 && digits.length !== 8) return null;
    return {
      r: Number.parseInt(digits.slice(0, 2), 16),
      g: Number.parseInt(digits.slice(2, 4), 16),
      b: Number.parseInt(digits.slice(4, 6), 16),
      a: digits.length === 8 ? Number.parseInt(digits.slice(6, 8), 16) / 255 : 1,
    };
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/iu.exec(
    value,
  );
  if (rgb) {
    const alpha = parseAlpha(rgb[4]);
    return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]), a: alpha };
  }
  return null;
}

/** `ratio` of `top` over `base`, as an opaque colour. Unparseable input returns `base`. */
export function mix(top: string, base: string, ratio: number): string {
  const a = parseColor(top);
  const b = parseColor(base);
  if (!a || !b) return base;
  const k = Math.min(1, Math.max(0, ratio));
  const channel = (x: number, y: number) => Math.round(x * k + y * (1 - k));
  return `rgb(${channel(a.r, b.r)}, ${channel(a.g, b.g)}, ${channel(a.b, b.b)})`;
}

/** `color` at `alpha` opacity, for frosted floating layers. Unparseable input is returned as is. */
export function withAlpha(color: string, alpha: number): string {
  const parsed = parseColor(color);
  if (!parsed) return color;
  const a = Math.min(1, Math.max(0, alpha));
  return `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${a})`;
}
