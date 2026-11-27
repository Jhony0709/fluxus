/** Colour maths for the validator: OKLCH to sRGB, luminance and WCAG contrast. No DOM. */

export interface Oklch {
  l: number;
  c: number;
  h: number;
  alpha: number;
}

const linear = ({ l, c, h }: Oklch): [number, number, number] => {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
};

const clamp = (v: number): number => Math.min(1, Math.max(0, v));

/** True when the colour exists in sRGB; outside it a browser clips, and each one may clip its own way. */
export function inSrgb(color: Oklch): boolean {
  return linear(color).every((v) => v >= -0.0005 && v <= 1.0005);
}

/** sRGB bytes, as a canvas would paint it (channels clipped). */
export function toSrgb(color: Oklch): [number, number, number] {
  return linear(color).map((v) => {
    const x = clamp(v);
    return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
  }) as [number, number, number];
}

/** WCAG relative luminance. */
export function luminance(color: Oklch): number {
  const [r, g, b] = linear(color).map(clamp) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two opaque colours, 1 to 21. */
export function contrast(a: Oklch, b: Oklch): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
