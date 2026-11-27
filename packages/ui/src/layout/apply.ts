/**
 * A change of layout that is seen: the attributes are written inside a
 * transaction of the cell engine, so every container of the page travels to
 * where it ends. Without a framework; `LayoutProvider` is this for React.
 */
import { layoutAttrs, layoutStyle, type LayoutSettings } from './config';

export interface ApplyLayoutOptions {
  /** Travel there. Default: true. */
  animate?: boolean;
}

/** Write a layout on the shell element, as the server does on the first paint. */
export function writeLayout(shell: HTMLElement, settings: LayoutSettings): void {
  for (const [name, value] of Object.entries(layoutAttrs(settings))) shell.setAttribute(name, value);
  shell.style.removeProperty('--fx-grid-min');
  for (const [name, value] of Object.entries(layoutStyle(settings))) shell.style.setProperty(name, value);
  // Folded away, the navigation must not be reached by keyboard or read aloud.
  for (const nav of shell.querySelectorAll(':scope > .fx-shell__nav')) nav.toggleAttribute('inert', settings.shell === 'focus');
}

/** Change the layout of a shell. Resolves when everything has settled. */
export async function applyLayout(shell: HTMLElement, settings: LayoutSettings, options: ApplyLayoutOptions = {}): Promise<void> {
  if (options.animate === false) {
    writeLayout(shell, settings);
    return;
  }
  // The engine is the one the page already loads after its first paint: a transition waits for it.
  const { layoutTransaction } = await import('@fluxus-ui/core/cells');
  await layoutTransaction(() => writeLayout(shell, settings), { scheme: 'standard' });
}
