import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { parseLayoutConfig, resolveLayout, type LayoutConfig, type LayoutSettings } from '../layout/config';

export interface LayoutContextValue {
  /** What the user chose, complete. */
  config: LayoutConfig;
  /** The tenant's default under it, if there is one. */
  tenant: unknown;
  /**
   * Change it. With `screen`, only for that screen. Every container of the
   * page travels to where it ends; resolves when they have settled.
   */
  setLayout(patch: Partial<LayoutSettings>, options?: { screen?: string }): Promise<void>;
}

const LayoutContext = createContext<LayoutContextValue | null>(null);

export interface LayoutProviderProps {
  /** The stored configuration of the user, as it comes: it is parsed here. */
  initial?: unknown;
  /** The default of the tenant, under the user's. */
  tenant?: unknown;
  /** Called with the new configuration after a change, to store it. */
  onChange?: (config: LayoutConfig) => void;
  children?: ReactNode;
}

/** Holds the layout of the application and changes it as one transition of the whole page. */
export function LayoutProvider({ initial, tenant, onChange, children }: LayoutProviderProps) {
  const [config, setConfig] = useState(() => parseLayoutConfig(initial));
  const latest = useRef(config);
  latest.current = config;
  const saved = useRef(onChange);
  saved.current = onChange;

  const setLayout = useCallback<LayoutContextValue['setLayout']>(async (patch, options) => {
    const now = latest.current;
    const next = parseLayoutConfig(
      options?.screen === undefined
        ? { ...now, ...patch }
        : { ...now, screens: { ...now.screens, [options.screen]: { ...now.screens?.[options.screen], ...patch } } },
    );
    // The engine the page already loads after its first paint: a transition waits for it.
    const { layoutTransaction } = await import('@fluxus-ui/core/cells');
    await layoutTransaction(() => flushSync(() => setConfig(next)), { scheme: 'standard' });
    saved.current?.(next);
  }, []);

  const value = useMemo(() => ({ config, tenant, setLayout }), [config, tenant, setLayout]);
  return <LayoutContext.Provider value={value}>{children}</LayoutContext.Provider>;
}

/** The layout of a screen and the way to change it. Outside a provider, the defaults and no way. */
export function useLayout(screen?: string): LayoutContextValue & { settings: LayoutSettings } {
  const context = useContext(LayoutContext);
  return useMemo(() => {
    const value = context ?? { config: parseLayoutConfig(undefined), tenant: undefined, setLayout: () => Promise.resolve() };
    return { ...value, settings: resolveLayout([value.tenant, value.config], screen) };
  }, [context, screen]);
}
