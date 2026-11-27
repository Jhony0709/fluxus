/**
 * Theme engine — reads token documents (Design Tokens Community Group format,
 * 2025.10), checks them against the contract and writes CSS. Pure functions,
 * no DOM: the same code runs in the build and on a server that receives a
 * tenant's theme (SPEC §14.3).
 */
import { tokens as motion } from '@fluxus-ui/core/base';
import { contrast, inSrgb, toSrgb, type Oklch } from './color';
import { CONTRACT, CONTRAST, FLOOR, MEMBRANE_SURFACES, RESERVED, type TokenType } from './contract';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
/** A token document: groups of tokens, each with `$value` and `$type`. */
export type TokenDocument = { [key: string]: Json };
export type Mode = 'light' | 'dark';
type Seed = 'accent' | 'neutral';

interface Token {
  path: string;
  type: TokenType | null;
  value: Json;
  /** Its value in dark, for colours that have another one. */
  dark: Json | undefined;
  /** Its hue and chroma follow a seed: the value is what the default seed gives. */
  seed: Seed | null;
}
type Tokens = Map<string, Token>;

export interface Issue {
  rule: 'contract' | 'reference' | 'value' | 'reserved' | 'contrast' | 'membrane' | 'touch' | 'font' | 'gamut';
  token: string;
  message: string;
}

export interface Report {
  ok: boolean;
  errors: Issue[];
  warnings: Issue[];
}

export interface ResolvedToken {
  path: string;
  /** The custom property: `--fx-surface-page`. */
  name: string;
  type: TokenType;
  css: string;
  /** For colours: what is painted in each mode, as `#rrggbb`. */
  light?: string;
  dark?: string;
}

export interface ValidateOptions {
  /** Check with these seeds instead of the theme's: a user's own accent, before saving it. */
  seeds?: Partial<Record<Seed, { h?: number; c?: number }>>;
}

/** Where Fluxus keeps what the format has no field for. */
const EXT = 'dev.fluxus';
const MODES: readonly Mode[] = ['light', 'dark'];

type Dict = { [key: string]: Json };
const isDict = (v: Json | undefined): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);
const extOf = (node: Dict): Dict => {
  const all = node.$extensions;
  const own = isDict(all) ? all[EXT] : undefined;
  return isDict(own) ? own : {};
};
const aliasOf = (v: Json | undefined): string | null =>
  typeof v === 'string' && /^\{[^{}]+\}$/.test(v) ? v.slice(1, -1) : null;
const num = (v: number): string => String(Math.round(v * 10000) / 10000).replace(/^(-?)0\./, '$1.');

/** `surface.page` → `--fx-surface-page`; a seed loses its group and a `default` its name. */
export const cssVar = (path: string): string => {
  const parts = path.split('.');
  if (parts[0] === 'seed') parts.shift();
  if (parts.length > 1 && parts[parts.length - 1] === 'default') parts.pop();
  return `--fx-${parts.join('-')}`;
};

const flatten = (doc: Dict): Tokens => {
  const out: Tokens = new Map();
  const walk = (node: Dict, path: string[], inherited: TokenType | null): void => {
    const type = typeof node.$type === 'string' ? (node.$type as TokenType) : inherited;
    if ('$value' in node) {
      const ext = extOf(node);
      out.set(path.join('.'), {
        path: path.join('.'),
        type,
        value: node.$value as Json,
        dark: ext.dark,
        seed: ext.seed === 'accent' || ext.seed === 'neutral' ? ext.seed : null,
      });
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (!key.startsWith('$') && isDict(child)) walk(child, [...path, key], type);
    }
  };
  walk(doc, [], null);
  return out;
};

interface Model {
  name: string;
  /** False when the theme gives up the cell membrane to have translucent cards. */
  membrane: boolean;
  base: Tokens;
  tokens: Tokens;
  /** What the theme changes, as written. */
  own: Tokens;
  /** Density, radius: each value of each axis is a delta over the base. */
  variants: Array<{ axis: string; value: string; delta: Tokens }>;
  issues: Issue[];
}

/** The group a theme may add tokens to: the application's own. Everything else is the contract's. */
const APP_GROUP = 'app';

/** A delta over the base: an unknown token is an error, a missing type is the base's. A theme (`open`) may add its application's, with their type. */
const overlay = (base: Tokens, delta: Tokens, issues: Issue[], where: string, open = false): Tokens => {
  const out = new Map(base);
  for (const [path, token] of delta) {
    const known = base.get(path);
    if (!known) {
      if (open && path.startsWith(`${APP_GROUP}.`)) {
        if (token.type) out.set(path, token);
        else issues.push({ rule: 'contract', token: path, message: `${where} adds "${path}" without a $type` });
      } else issues.push({ rule: 'contract', token: path, message: `${where} sets "${path}", which the base does not have` });
      continue;
    }
    const merged = { ...token, type: token.type ?? known.type };
    delta.set(path, merged);
    out.set(path, merged);
  }
  return out;
};

const modelOf = (baseDoc: TokenDocument, themeDoc?: TokenDocument, options: ValidateOptions = {}): Model => {
  const issues: Issue[] = [];
  const base = flatten(baseDoc);
  const variants: Model['variants'] = [];
  const axes = extOf(baseDoc).variants;
  if (isDict(axes)) {
    for (const [axis, values] of Object.entries(axes)) {
      if (!isDict(values)) continue;
      for (const [value, tree] of Object.entries(values)) {
        if (!isDict(tree)) continue;
        const delta = flatten(tree);
        overlay(base, delta, issues, `variant ${axis}=${value}`);
        variants.push({ axis, value, delta });
      }
    }
  }
  const meta = themeDoc ? extOf(themeDoc) : extOf(baseDoc);
  const name = typeof meta.name === 'string' ? meta.name : 'base';
  const capabilities = isDict(meta.capabilities) ? meta.capabilities : {};
  const own = themeDoc ? flatten(themeDoc) : new Map<string, Token>();
  const tokens = overlay(base, own, issues, `theme "${name}"`, true);
  for (const [seed, given] of Object.entries(options.seeds ?? {})) {
    for (const part of ['h', 'c'] as const) {
      const path = `seed.${seed}.${part}`;
      const known = tokens.get(path);
      const value = given?.[part];
      if (known && typeof value === 'number') tokens.set(path, { ...known, value });
    }
  }
  return { name, membrane: capabilities.membrane !== false, base, tokens, own, variants, issues };
};

/* ------------------------------------------------------------------ */
/* Values                                                              */
/* ------------------------------------------------------------------ */

const numberOf = (tokens: Tokens, path: string, seen = new Set<string>()): number | null => {
  const token = tokens.get(path);
  if (!token || seen.has(path)) return null;
  seen.add(path);
  const ref = aliasOf(token.value);
  if (ref) return numberOf(tokens, ref, seen);
  return typeof token.value === 'number' ? token.value : null;
};

/** What a colour token paints in a mode, with its seed applied. */
const colorOf = (model: Model, tokens: Tokens, path: string, mode: Mode, seen = new Set<string>()): Oklch | null => {
  const token = tokens.get(path);
  if (!token || seen.has(path)) return null;
  seen.add(path);
  const value = mode === 'dark' && token.dark !== undefined ? token.dark : token.value;
  const ref = aliasOf(value);
  if (ref) return colorOf(model, tokens, ref, mode, seen);
  if (!isDict(value) || value.colorSpace !== 'oklch' || !Array.isArray(value.components)) return null;
  const [l, c, h] = value.components;
  if (typeof l !== 'number' || typeof c !== 'number' || typeof h !== 'number') return null;
  const alpha = typeof value.alpha === 'number' ? value.alpha : 1;
  if (!token.seed) return { l, c, h, alpha };
  const unit = numberOf(model.base, `seed.${token.seed}.c`);
  const chroma = numberOf(tokens, `seed.${token.seed}.c`);
  const hue = numberOf(tokens, `seed.${token.seed}.h`);
  if (!unit || chroma === null || hue === null) return null;
  return { l, c: (c / unit) * chroma, h: hue, alpha };
};

/** A dimension in CSS pixels (1rem = 16px). */
const pxOf = (tokens: Tokens, path: string, seen = new Set<string>()): number | null => {
  const token = tokens.get(path);
  if (!token || seen.has(path)) return null;
  seen.add(path);
  const ref = aliasOf(token.value);
  if (ref) return pxOf(tokens, ref, seen);
  const v = token.value;
  if (!isDict(v) || typeof v.value !== 'number') return null;
  return v.unit === 'rem' ? v.value * 16 : v.unit === 'px' ? v.value : null;
};

const dimensionCss = (v: Json): string | null => {
  if (!isDict(v) || typeof v.value !== 'number' || (v.unit !== 'px' && v.unit !== 'rem')) return null;
  return v.value === 0 ? '0' : `${num(v.value)}${v.unit}`;
};

const colorCss = (model: Model, v: Json, seed: Seed | null): string | null => {
  if (!isDict(v) || v.colorSpace !== 'oklch' || !Array.isArray(v.components)) return null;
  const [l, c, h] = v.components;
  if (typeof l !== 'number' || typeof c !== 'number' || typeof h !== 'number') return null;
  const alpha = typeof v.alpha === 'number' && v.alpha < 1 ? ` / ${num(v.alpha)}` : '';
  if (!seed) return `oklch(${num(l)} ${num(c)} ${num(h)}${alpha})`;
  const unit = numberOf(model.base, `seed.${seed}.c`);
  if (!unit) return null;
  const k = Math.round((c / unit) * 10000) / 10000;
  const chroma = k === 0 ? '0' : k === 1 ? `var(--fx-${seed}-c)` : `calc(var(--fx-${seed}-c)*${num(k)})`;
  return `oklch(${num(l)} ${chroma} var(--fx-${seed}-h)${alpha})`;
};

const GENERIC = /^(serif|sans-serif|monospace|system-ui|ui-[a-z-]+|-apple-system|cursive|fantasy|emoji|math)$/;

/** One value (the light one or the dark one) of a token, as CSS. */
const valueCss = (model: Model, token: Token, v: Json): string | null => {
  const ref = aliasOf(v);
  if (ref) return `var(${cssVar(ref)})`;
  switch (token.type) {
    case 'color':
      return colorCss(model, v, token.seed);
    case 'dimension':
      return dimensionCss(v);
    case 'number':
    case 'fontWeight':
      return typeof v === 'number' ? num(v) : null;
    case 'duration':
      return isDict(v) && typeof v.value === 'number' && (v.unit === 'ms' || v.unit === 's') ? `${num(v.value)}${v.unit}` : null;
    case 'cubicBezier':
      return Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === 'number')
        ? `cubic-bezier(${(v as number[]).map(num).join(',')})`
        : null;
    case 'fontFamily': {
      const names = typeof v === 'string' ? [v] : Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : null;
      return names ? names.map((name) => (GENERIC.test(name) ? name : `'${name}'`)).join(',') : null;
    }
    case 'shadow': {
      const layers = Array.isArray(v) ? v : [v];
      const out = layers.map((layer) => {
        if (!isDict(layer)) return null;
        const part = (x: Json | undefined): string | null => {
          const to = aliasOf(x);
          return to ? `var(${cssVar(to)})` : x === undefined ? null : dimensionCss(x);
        };
        const to = aliasOf(layer.color);
        const color = to ? `var(${cssVar(to)})` : layer.color === undefined ? null : colorCss(model, layer.color, null);
        const parts = [part(layer.offsetX), part(layer.offsetY), part(layer.blur), part(layer.spread), color];
        return parts.includes(null) ? null : `${layer.inset === true ? 'inset ' : ''}${parts.join(' ')}`;
      });
      return out.includes(null) ? null : out.join(',');
    }
    default:
      return null;
  }
};

const cssOf = (model: Model, token: Token): string | null => {
  const light = valueCss(model, token, token.value);
  if (light === null || token.dark === undefined) return light;
  // Only a colour can have two values: light-dark() takes nothing else.
  if (token.type !== 'color') return null;
  const dark = valueCss(model, token, token.dark);
  return dark === null ? null : dark === light ? light : `light-dark(${light},${dark})`;
};

/* ------------------------------------------------------------------ */
/* Dependencies                                                        */
/* ------------------------------------------------------------------ */

const collect = (v: Json | undefined, out: Set<string>): void => {
  const ref = aliasOf(v);
  if (ref) out.add(ref);
  else if (Array.isArray(v)) for (const x of v) collect(x, out);
  else if (isDict(v)) for (const x of Object.values(v)) collect(x, out);
};
const depsOf = (token: Token): Set<string> => {
  const out = new Set<string>();
  collect(token.value, out);
  collect(token.dark, out);
  if (token.seed) {
    out.add(`seed.${token.seed}.h`);
    out.add(`seed.${token.seed}.c`);
  }
  return out;
};
/** Every token that reads one of `changed`, directly or through others. A custom property is resolved where it is declared, so these have to be declared again wherever `changed` is. */
const dependentsOf = (tokens: Tokens, changed: Set<string>): Set<string> => {
  const out = new Set<string>();
  for (let grew = true; grew; ) {
    grew = false;
    for (const token of tokens.values()) {
      if (out.has(token.path) || changed.has(token.path)) continue;
      for (const dep of depsOf(token)) {
        if (changed.has(dep) || out.has(dep)) {
          out.add(token.path);
          grew = true;
          break;
        }
      }
    }
  }
  return out;
};
/** True when following what a token reads leads back to it. */
const loops = (tokens: Tokens, start: string): boolean => {
  const seen = new Set<string>();
  const walk = (path: string): boolean => {
    for (const dep of depsOf(tokens.get(path) ?? { path, type: null, value: null, dark: undefined, seed: null })) {
      if (dep === start) return true;
      if (seen.has(dep)) continue;
      seen.add(dep);
      if (walk(dep)) return true;
    }
    return false;
  };
  return walk(start);
};
const seedsOf = (tokens: Tokens): Set<string> => new Set([...tokens.keys()].filter((path) => path.startsWith('seed.')));

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

/**
 * Check a theme against the contract. With only the base, it checks the base.
 * Errors make the theme unusable; warnings are things to know.
 */
export function validateTheme(base: TokenDocument, theme?: TokenDocument, options?: ValidateOptions): Report {
  const model = modelOf(base, theme, options);
  const errors: Issue[] = [...model.issues];
  const warnings: Issue[] = [];
  const { tokens } = model;

  for (const [path, type] of Object.entries(CONTRACT)) {
    const token = tokens.get(path);
    if (!token) errors.push({ rule: 'contract', token: path, message: `"${path}" is missing` });
    else if (token.type !== type) {
      errors.push({ rule: 'contract', token: path, message: `"${path}" is ${token.type ?? 'untyped'}; the contract says ${type}` });
    }
  }

  const names = new Map<string, string>();
  const everything = [tokens, ...model.variants.map((variant) => new Map([...tokens, ...variant.delta]))];
  // The same fault shows in the base and in every variant: it is reported once.
  const told = new Set<string>();
  const once = (issue: Issue): void => {
    if (told.has(issue.message)) return;
    told.add(issue.message);
    errors.push(issue);
  };
  for (const set of everything) {
    for (const token of set.values()) {
      for (const dep of depsOf(token)) {
        if (!set.has(dep)) once({ rule: 'reference', token: token.path, message: `"${token.path}" points to "${dep}", which does not exist` });
      }
      if (cssOf(model, token) === null) {
        once({ rule: 'value', token: token.path, message: `"${token.path}" has a value that is not a valid ${token.type ?? 'token'}` });
      }
    }
  }
  for (const token of tokens.values()) {
    const name = cssVar(token.path);
    if ((RESERVED as readonly string[]).includes(name)) {
      errors.push({ rule: 'reserved', token: token.path, message: `"${token.path}" would be ${name}, which the motion engine writes` });
    }
    const taken = names.get(name);
    if (taken) errors.push({ rule: 'value', token: token.path, message: `"${token.path}" and "${taken}" are both ${name}` });
    names.set(name, token.path);
    if (loops(tokens, token.path)) {
      errors.push({ rule: 'reference', token: token.path, message: `"${token.path}" points to itself` });
    }
  }
  // What follows reads values: without a sound structure it would only add noise.
  if (errors.length > 0) return { ok: false, errors, warnings };

  for (const mode of MODES) {
    for (const [fg, bg, min] of CONTRAST) {
      const a = colorOf(model, tokens, fg, mode);
      const b = colorOf(model, tokens, bg, mode);
      if (!a || !b) continue;
      const ratio = contrast(a, b);
      if (ratio < min) {
        errors.push({
          rule: 'contrast',
          token: fg,
          message: `"${fg}" on "${bg}" is ${ratio.toFixed(2)}:1 in ${mode}; it needs ${min}:1`,
        });
      }
    }
    for (const path of MEMBRANE_SURFACES) {
      const color = colorOf(model, tokens, path, mode);
      if (!color || color.alpha >= 1) continue;
      const issue: Issue = {
        rule: 'membrane',
        token: path,
        message: `"${path}" is translucent in ${mode}: the cell membrane cannot pour it (SPEC §8.6, 4)`,
      };
      if (model.membrane) errors.push({ ...issue, message: `${issue.message}. Set capabilities.membrane to false to give the membrane up` });
      else warnings.push(issue);
    }
    const outside: string[] = [];
    for (const token of tokens.values()) {
      if (token.type !== 'color') continue;
      const value = mode === 'dark' && token.dark !== undefined ? token.dark : token.value;
      if (aliasOf(value)) continue;
      const color = colorOf(model, tokens, token.path, mode);
      if (color && !inSrgb(color)) outside.push(token.path);
    }
    if (outside[0]) {
      warnings.push({
        rule: 'gamut',
        token: outside[0],
        message: `${outside.length} colour${outside.length === 1 ? ' is' : 's are'} outside sRGB in ${mode} and will be clipped: ${outside.join(', ')}`,
      });
    }
  }

  const floors: Array<[Issue['rule'], string, number]> = [
    ['touch', 'target.min', FLOOR.touch],
    ['font', 'type.body.size', FLOOR.body],
    ['font', 'type.caption.size', FLOOR.caption],
  ];
  everything.forEach((set, i) => {
    const where = i === 0 ? '' : ` with ${model.variants[i - 1]?.axis}=${model.variants[i - 1]?.value}`;
    for (const [rule, path, floor] of floors) {
      const px = pxOf(set, path);
      // A variant is only named when it is the one that breaks the floor.
      if (i > 0 && px === pxOf(tokens, path)) continue;
      if (px !== null && px < floor) {
        errors.push({ rule, token: path, message: `"${path}" is ${num(px)}px${where}; the floor is ${floor}px` });
      }
    }
  });

  return { ok: errors.length === 0, errors, warnings };
}

/* ------------------------------------------------------------------ */
/* CSS                                                                 */
/* ------------------------------------------------------------------ */

const block = (model: Model, selector: string, list: Token[], first: string[] = [], last: string[] = []): string => {
  const lines = [...first, ...list.map((token) => `${cssVar(token.path)}: ${cssOf(model, token) ?? 'initial'};`), ...last];
  return lines.length ? `  ${selector} {\n${lines.map((line) => `    ${line}`).join('\n')}\n  }\n` : '';
};

const sameToken = (model: Model, a: Token | undefined, b: Token | undefined): boolean =>
  !!a && !!b && cssOf(model, a) === cssOf(model, b);

/** What a theme declares on its element: what it changes, and what reads it and the shared block does not cover. */
const themeBlock = (model: Model): string => {
  const changed = new Set(
    [...model.own.keys()].filter((path) => !sameToken(model, model.base.get(path), model.tokens.get(path))),
  );
  const covered = dependentsOf(model.base, seedsOf(model.base));
  const again = [...dependentsOf(model.tokens, changed)].filter((path) => !covered.has(path));
  const list = [...model.tokens.values()].filter((token) => changed.has(token.path) || again.includes(token.path));
  return block(model, `[data-fx-theme='${model.name}']`, list);
};

const PAINT = ['background-color', 'color', 'border-color', 'outline-color', 'fill', 'stroke', 'box-shadow', 'border-radius'];

/**
 * The whole stylesheet: the base, its variants and the themes that ship with
 * the application. A theme that arrives later (a tenant's) goes in its own
 * sheet, with `themeToCss`.
 */
export function tokensToCss(base: TokenDocument, themes: TokenDocument[] = []): string {
  const model = modelOf(base);
  const seeded = dependentsOf(model.base, seedsOf(model.base));
  const all = [...model.base.values()];
  const motionLines = [
    ...Object.entries(motion.duration).map(([name, ms]) => `--fx-duration-${name}: ${ms}ms;`),
    ...Object.entries(motion.easing).map(([name, curve]) => `--fx-ease-${name}: ${curve.replace(/\s+/g, '')};`),
  ];
  const themed = themes.map((doc) => modelOf(base, doc));
  // Inside another theme, the base takes back what the themes of this sheet change.
  const reset = new Set<string>();
  for (const theme of themed) {
    for (const path of theme.own.keys()) if (!seeded.has(path)) reset.add(path);
  }
  for (const path of dependentsOf(model.base, reset)) if (!seeded.has(path)) reset.add(path);

  const out = [
    '/* Generated by @fluxus-ui/ui (scripts/build-tokens.mjs). Do not edit: change tokens/*.tokens.json. */',
    '@layer fx.reset, fx.tokens, fx.layout, fx.components, fx.utilities;',
    '@layer fx.tokens {',
    block(model, ':root', all.filter((token) => !seeded.has(token.path)), ['color-scheme: light dark;'], motionLines),
    // A custom property is resolved where it is declared: what follows a seed is declared again on every theme.
    block(model, ':root,\n  [data-fx-theme]', all.filter((token) => seeded.has(token.path))),
    `  [data-fx-mode='light'] {\n    color-scheme: light;\n  }\n`,
    `  [data-fx-mode='dark'] {\n    color-scheme: dark;\n  }\n`,
    ...model.variants.map((variant) => {
      const changed = new Set(variant.delta.keys());
      const tokens = new Map([...model.base, ...variant.delta]);
      const again = dependentsOf(tokens, changed);
      return block(
        model,
        `[data-fx-${variant.axis}='${variant.value}']`,
        [...tokens.values()].filter((token) => changed.has(token.path) || again.has(token.path)),
      );
    }),
    themed.length ? block(model, `[data-fx-theme='base']`, all.filter((token) => reset.has(token.path))) : '',
    ...themed.map(themeBlock),
    // A change of look is seen, not jumped to: only while `data-fx-theming` is set (see applyAppearance).
    `  [data-fx-theming],\n  [data-fx-theming] *,\n  [data-fx-theming] *::before,\n  [data-fx-theming] *::after {\n    transition: ${PAINT.map(
      (property) => `${property} var(--fx-duration-normal) var(--fx-ease-standard)`,
    ).join(',\n      ')};\n  }\n`,
    `  @media (prefers-reduced-motion: reduce) {\n    [data-fx-theming],\n    [data-fx-theming] *,\n    [data-fx-theming] *::before,\n    [data-fx-theming] *::after {\n      transition: none;\n    }\n  }\n`,
    '}',
    '',
  ];
  return out.filter((part) => part !== '').join('\n').replace(/\n\n+/g, '\n') + '\n';
}

/** The sheet of one theme, to serve after `tokens.css`. Validate it first: this writes what it is given. */
export function themeToCss(base: TokenDocument, theme: TokenDocument): string {
  return `@layer fx.tokens {\n${themeBlock(modelOf(base, theme))}}\n`;
}

const hex = (color: Oklch): string =>
  `#${toSrgb(color)
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;

/** Every token of a theme with its custom property and what it resolves to: for documentation and tests. */
export function describeTokens(base: TokenDocument, theme?: TokenDocument, options?: ValidateOptions): ResolvedToken[] {
  const model = modelOf(base, theme, options);
  const out: ResolvedToken[] = [];
  for (const token of model.tokens.values()) {
    if (!token.type) continue;
    const entry: ResolvedToken = { path: token.path, name: cssVar(token.path), type: token.type, css: cssOf(model, token) ?? '' };
    if (token.type === 'color') {
      const light = colorOf(model, model.tokens, token.path, 'light');
      const dark = colorOf(model, model.tokens, token.path, 'dark');
      if (light) entry.light = hex(light);
      if (dark) entry.dark = hex(dark);
    }
    out.push(entry);
  }
  return out;
}

/** The names of the themes and variants a base and its themes define: what the attributes accept. */
export function describeAxes(base: TokenDocument, themes: TokenDocument[] = []): Record<string, string[]> {
  const model = modelOf(base);
  const out: Record<string, string[]> = { theme: ['base', ...themes.map((doc) => modelOf(base, doc).name)] };
  for (const variant of model.variants) (out[variant.axis] ??= []).push(variant.value);
  return out;
}
