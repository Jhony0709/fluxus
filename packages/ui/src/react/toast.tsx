import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createToaster, type ToastInput, type ToasterOptions, type Toaster } from '../toast/toaster';

const ToastContext = createContext<Toaster | null>(null);

export type ToastProviderProps = ToasterOptions & { children?: ReactNode };

/** The stack of toasts of the page (SPEC §14.28). Its options are read when it mounts. */
export function ToastProvider({ children, ...options }: ToastProviderProps) {
  const [toaster, setToaster] = useState<Toaster | null>(null);
  useEffect(() => {
    const made = createToaster(options);
    setToaster(made);
    return () => made.destroy();
  }, []);
  return <ToastContext.Provider value={toaster}>{children}</ToastContext.Provider>;
}

/** `show` a toast and get its id; `dismiss` it by that id. Inside a `ToastProvider`. */
export function useToast(): { show: (toast: ToastInput) => string; dismiss: (id: string) => void } {
  const toaster = useContext(ToastContext);
  return useMemo(() => ({ show: (toast: ToastInput) => toaster?.show(toast) ?? '', dismiss: (id: string) => toaster?.dismiss(id) }), [toaster]);
}
