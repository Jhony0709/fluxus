/**
 * What a control tells the icons inside it: whether it is on (open, checked) and that it was pressed. The icon
 * of `@fluxus-ui/native/icon` reads it, so that the app wires nothing. No SVG here. (SPEC §15.12)
 */
import { createContext, useContext, useMemo, useRef, type ReactNode } from 'react';

export interface IconHost {
  on: boolean;
  /** The colour of the control's text: its icons take it unless they are given one. */
  ink?: string;
  /** Called with the name of a push: 'press'. It returns how to stop listening. */
  listen: (fn: (name: string) => void) => () => void;
}

const Context = createContext<IconHost | null>(null);

export const useIconHost = (): IconHost | null => useContext(Context);

type Aria = { 'aria-expanded'?: boolean | null; 'aria-checked'?: boolean | 'mixed' | null };

/** On, as on the web: open, or checked. */
export const isOn = (props: Aria): boolean => props['aria-expanded'] === true || props['aria-checked'] === true;

/** For a control: the host its icons read, and the push to give them when it is pressed. */
export function useHostFor(on: boolean, ink?: string): { host: IconHost; push: (name: string) => void } {
  const listeners = useRef(new Set<(name: string) => void>());
  const host = useMemo<IconHost>(
    () => ({
      on,
      ink,
      listen: (fn) => {
        listeners.current.add(fn);
        return () => void listeners.current.delete(fn);
      },
    }),
    [on, ink],
  );
  const push = useRef((name: string) => {
    for (const fn of listeners.current) fn(name);
  }).current;
  return { host, push };
}

export function IconHostProvider({ host, children }: { host: IconHost; children: ReactNode }) {
  return <Context.Provider value={host}>{children}</Context.Provider>;
}
