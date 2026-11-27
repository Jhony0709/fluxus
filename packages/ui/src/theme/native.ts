/**
 * A theme for React Native: what tokens.css says, as values a StyleSheet takes.
 * Colours as #rrggbb, or #rrggbbaa, for each mode; sizes in points (1rem is 16);
 * weights as strings. Font families and shadows are left out. (SPEC §15)
 */
import { describeTokens, type Mode, type TokenDocument } from './engine';

export interface NativeTheme {
  name: string;
  color: Record<Mode, Record<string, string>>;
  size: Record<string, number>;
  number: Record<string, number>;
  weight: Record<string, string>;
}

/** The two sides of `light-dark(a, b)`; anything else is the same in both modes. */
const sides = (css: string): [string, string] => {
  if (!css.startsWith('light-dark(')) return [css, css];
  const inner = css.slice(11, -1);
  let depth = 0;
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === '(') depth++;
    else if (inner[i] === ')') depth--;
    else if (inner[i] === ',' && !depth) return [inner.slice(0, i), inner.slice(i + 1)];
  }
  return [css, css];
};
/** `/ .45)` as the two digits a hex colour ends with; opaque is none. */
const alpha = (css: string): string => {
  const a = /\/\s*([\d.]+)\s*\)\s*$/.exec(css);
  return a ? Math.round(Number(a[1]) * 255).toString(16).padStart(2, '0') : '';
};

export function tokensToNative(base: TokenDocument, theme?: TokenDocument): NativeTheme {
  const tokens = describeTokens(base, theme);
  const byName = new Map(tokens.map((t) => [t.name, t.css]));
  const resolve = (css: string): string => {
    for (let hops = 0; hops < 8; hops++) {
      const ref = /^var\((--[\w-]+)\)$/.exec(css);
      if (!ref) return css;
      css = byName.get(ref[1]!) ?? '';
    }
    return css;
  };
  const ext = theme?.$extensions as { 'dev.fluxus'?: { name?: string } } | undefined;
  const out: NativeTheme = { name: ext?.['dev.fluxus']?.name ?? 'base', color: { light: {}, dark: {} }, size: {}, number: {}, weight: {} };
  for (const t of tokens) {
    const css = resolve(t.css);
    if (t.type === 'color' && t.light && t.dark) {
      const [light, dark] = sides(css);
      out.color.light[t.path] = t.light + alpha(light);
      out.color.dark[t.path] = t.dark + alpha(dark);
    } else if (t.type === 'dimension') {
      const m = /^(-?[\d.]+)(rem|px)$/.exec(css);
      if (!m) throw new Error(`tokensToNative: ${t.path} is "${css}", and only rem and px have a size in points.`);
      out.size[t.path] = Number(m[1]) * (m[2] === 'rem' ? 16 : 1);
    } else if (t.type === 'number') out.number[t.path] = Number(css);
    else if (t.type === 'fontWeight') out.weight[t.path] = css;
  }
  return out;
}
