/**
 * Rolling digits — a number that changes rolls to its new value.
 *
 * Each digit is a small wheel on its own spring: it rolls up when the number
 * grows and down when it shrinks, only as far as it has to. Units stay
 * units: digits are matched from the right, so a number that gains a figure
 * grows to the left. Whatever is not a digit (separators, a currency) keeps
 * its place, and what appears or goes does it by opening or closing its room.
 */

import { spring, type SpringHandle } from './spring';
import { prefersReducedMotion, resolveSpring, type SpringConfig, type SpringPreset } from './tokens';

export interface CounterOptions {
  /** The number to start with. Default: the one written in the element, or 0. */
  value?: number;
  /** How the number is written. Default: `Intl.NumberFormat` of the document's language. */
  format?: Intl.NumberFormat | ((value: number) => string);
  /** Which way the digits roll. 'auto': up when the number grows, down when it shrinks. Default: 'auto'. */
  direction?: 'auto' | 'up' | 'down';
  /** Spring preset or config of each digit. Default: 'smooth'. */
  spring?: SpringPreset | Partial<SpringConfig>;
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

export interface CounterHandle {
  readonly value: number;
  set(value: number): void;
  destroy(): void;
}

interface Glyph {
  key: string;
  char: string;
  digit: boolean;
}

interface Slot {
  key: string;
  el: HTMLElement;
  /** A digit: the wheel, the figure it shows and the one that follows it. */
  wheel: HTMLElement | null;
  shown: HTMLElement | null;
  next: HTMLElement | null;
  /** Position of the wheel: 13.4 is 40% of the way from a 3 to a 4. */
  at: number;
  roll: SpringHandle | null;
  /** How open its room is, 0 → 1. */
  room: SpringHandle | null;
  leaving: boolean;
}

const HIDDEN =
  'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0';

const EDGES = 'linear-gradient(to bottom, transparent, #000 22%, #000 78%, transparent)';

const mod10 = (n: number): number => ((Math.round(n) % 10) + 10) % 10;

export function createCounter(el: HTMLElement, options: CounterOptions = {}): CounterHandle {
  const config = resolveSpring(options.spring, 'smooth');
  const respectRM = options.respectReducedMotion ?? true;
  const direction = options.direction ?? 'auto';
  const formatter =
    options.format ?? new Intl.NumberFormat(document.documentElement.lang || undefined);

  /** The number as glyphs, each with a key that says which one it is across values. */
  const glyphsOf = (value: number): Glyph[] => {
    const glyphs: Glyph[] = [];
    const push = (text: string, key: (char: string, toRight: number, index: number) => string, tail: string): void => {
      const chars = Array.from(text);
      chars.forEach((char, index) => {
        const rest = chars.slice(index + 1).join('') + tail;
        const toRight = (rest.match(/\d/g) ?? []).length;
        glyphs.push({ key: key(char, toRight, index), char, digit: /\d/.test(char) });
      });
    };
    if (typeof formatter === 'function') {
      // No parts to go by: everything is counted from the right.
      push(formatter(value), (char, toRight) => (/\d/.test(char) ? `i${toRight}` : `c${toRight}`), '');
      return glyphs;
    }
    const parts = formatter.formatToParts(value);
    const seen = new Map<string, number>();
    parts.forEach((part, n) => {
      if (part.type === 'integer' || part.type === 'group') {
        // Whole digits and their separators are counted from the right of the whole part.
        const tail = parts
          .slice(n + 1)
          .filter((later) => later.type === 'integer' || later.type === 'group')
          .map((later) => later.value)
          .join('');
        push(part.value, (char, toRight) => (/\d/.test(char) ? `i${toRight}` : `g${toRight}`), tail);
      } else if (part.type === 'fraction') {
        push(part.value, (_char, _toRight, index) => `f${index}`, '');
      } else {
        const count = seen.get(part.type) ?? 0;
        seen.set(part.type, count + 1);
        push(part.value, (_char, _toRight, index) => `${part.type}${count}.${index}`, '');
      }
    });
    return glyphs;
  };
  const textOf = (value: number): string =>
    typeof formatter === 'function' ? formatter(value) : formatter.format(value);

  const written = Number((el.textContent ?? '').replace(/[^\d.-]/g, ''));
  let value = options.value ?? (Number.isFinite(written) ? written : 0);

  const savedHtml = el.innerHTML;
  const label = document.createElement('span');
  label.style.cssText = HIDDEN;
  const face = document.createElement('span');
  face.setAttribute('aria-hidden', 'true');
  face.style.cssText = 'display:inline-block;white-space:pre;font-variant-numeric:tabular-nums';
  el.replaceChildren(label, face);

  const slots = new Map<string, Slot>();
  const reduced = (): boolean => respectRM && prefersReducedMotion();

  /** Height of a line of digits, to roll by. */
  const lineOf = (slot: Slot): number => slot.wheel?.getBoundingClientRect().height || 0;

  const draw = (slot: Slot): void => {
    if (!slot.wheel || !slot.shown || !slot.next) return;
    const base = Math.floor(slot.at);
    const part = slot.at - base;
    const shown = String(mod10(base));
    if (slot.shown.textContent !== shown) {
      slot.shown.textContent = shown;
      slot.next.textContent = String(mod10(base + 1));
    }
    const rolling = part >= 0.0005;
    slot.wheel.style.translate = rolling ? `0 ${(-part * lineOf(slot)).toFixed(2)}px` : '';
    // While it rolls, a digit fades into the edges of its line instead of being cut by them.
    if (rolling !== (slot.el.style.maskImage !== '')) {
      slot.el.style.maskImage = rolling ? EDGES : '';
      slot.el.style.setProperty('-webkit-mask-image', rolling ? EDGES : '');
    }
  };

  const make = (glyph: Glyph): Slot => {
    const box = document.createElement('span');
    // Cut with clip-path: `overflow` would move the baseline of the line.
    box.style.cssText = 'display:inline-block;clip-path:inset(0 -1px);vertical-align:baseline';
    const slot: Slot = { key: glyph.key, el: box, wheel: null, shown: null, next: null, at: 0, roll: null, room: null, leaving: false };
    if (glyph.digit) {
      const wheel = document.createElement('span');
      wheel.style.cssText = 'display:inline-block;position:relative';
      const shown = document.createElement('span');
      const next = document.createElement('span');
      next.style.cssText = 'position:absolute;left:0;top:100%';
      wheel.append(shown, next);
      box.append(wheel);
      slot.wheel = wheel;
      slot.shown = shown;
      slot.next = next;
      slot.at = Number(glyph.char);
      draw(slot);
    } else {
      box.textContent = glyph.char;
    }
    return slot;
  };

  /** Open the room of a glyph that appears, close the one of a glyph that goes. */
  const open = (slot: Slot, animate: boolean): void => {
    const done = (): void => {
      slot.room = null;
      slot.el.style.width = '';
      slot.el.style.opacity = '';
      if (!slot.leaving) return;
      slot.roll?.stop();
      slot.el.remove();
      if (slots.get(slot.key) === slot) slots.delete(slot.key);
    };
    const to = slot.leaving ? 0 : 1;
    if (!animate) {
      slot.room?.stop();
      done();
      return;
    }
    if (slot.room && !slot.room.done) {
      slot.room.retarget(to);
      return;
    }
    slot.el.style.width = '';
    const natural = slot.el.getBoundingClientRect().width;
    const write = (v: number): void => {
      const shown = Math.min(1, Math.max(0, v));
      slot.el.style.width = `${(natural * shown).toFixed(2)}px`;
      slot.el.style.opacity = shown.toFixed(3);
    };
    write(1 - to);
    slot.room = spring({
      from: 1 - to,
      to,
      ...config,
      restDelta: 0.005,
      restSpeed: 0.01,
      onUpdate: write,
      onRest: done,
    });
  };

  const rollTo = (slot: Slot, digit: number, up: boolean, animate: boolean): void => {
    if (!animate) {
      slot.roll?.stop();
      slot.roll = null;
      slot.at = digit;
      draw(slot);
      return;
    }
    // The nearest position, the way it rolls, that shows the digit.
    let target = up ? Math.ceil(slot.at - 0.001) : Math.floor(slot.at + 0.001);
    target += up ? mod10(digit - target) : -mod10(target - digit);
    if (Math.abs(target - slot.at) < 0.001) return;
    const write = (v: number): void => {
      slot.at = v;
      draw(slot);
    };
    if (slot.roll && !slot.roll.done) {
      slot.roll.retarget(target);
      return;
    }
    slot.roll = spring({
      from: slot.at,
      to: target,
      ...config,
      restDelta: 0.002,
      restSpeed: 0.01,
      onUpdate: write,
      onRest: (v) => write(mod10(v)),
    });
  };

  const render = (next: number, animate: boolean): void => {
    const up = direction === 'auto' ? next >= value : direction === 'up';
    value = next;
    label.textContent = textOf(next);
    const glyphs = glyphsOf(next);
    const wanted = new Set(glyphs.map((glyph) => glyph.key));
    for (const slot of slots.values()) {
      if (wanted.has(slot.key) || slot.leaving) continue;
      slot.leaving = true;
      open(slot, animate);
    }
    // In the order the number is written; what is leaving stays where it was.
    let cursor = face.firstElementChild;
    for (const glyph of glyphs) {
      let slot = slots.get(glyph.key);
      // A room that changes between digit and sign is another room.
      if (slot && (slot.wheel !== null) !== glyph.digit) {
        slot.el.remove();
        slots.delete(glyph.key);
        slot = undefined;
      }
      const fresh = !slot;
      if (!slot) {
        slot = make(glyph);
        slots.set(glyph.key, slot);
      }
      while (cursor && cursor !== slot.el && slots.get(cursor.getAttribute('data-k') ?? '')?.leaving) {
        cursor = cursor.nextElementSibling;
      }
      if (cursor !== slot.el) face.insertBefore(slot.el, cursor);
      else cursor = cursor.nextElementSibling;
      slot.el.setAttribute('data-k', glyph.key);
      if (fresh && animate) {
        // A digit that appears rolls in from the blank before it.
        if (slot.wheel) {
          slot.at = Number(glyph.char) + (up ? -1 : 1) * 0.6;
          draw(slot);
        }
        open(slot, true);
      } else if (slot.leaving) {
        slot.leaving = false;
        open(slot, animate);
      }
      if (slot.wheel) rollTo(slot, Number(glyph.char), up, animate);
      else if (slot.el.textContent !== glyph.char) slot.el.textContent = glyph.char;
    }
  };

  render(value, false);

  return {
    get value() {
      return value;
    },
    set(next: number) {
      if (!Number.isFinite(next) || next === value) return;
      render(next, !reduced());
    },
    destroy() {
      for (const slot of slots.values()) {
        slot.roll?.stop();
        slot.room?.stop();
      }
      slots.clear();
      el.innerHTML = savedHtml;
    },
  };
}
