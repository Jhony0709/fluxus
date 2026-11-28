/**
 * The haptics of the main entry, by registration: it never imports the library of haptics. `enableHaptics()` of
 * `@fluxus-ui/native/haptics` gives it the real one; without it, nothing is felt and nothing breaks. (SPEC §15.14)
 */
export type HapticKind = 'success' | 'warning' | 'error' | 'light' | 'medium' | 'selection';

let felt: ((kind: HapticKind) => unknown) | null = null;

/** What makes a haptic; null for none. */
export const setHaptics = (fn: ((kind: HapticKind) => unknown) | null): void => {
  felt = fn;
};

/** A haptic, if there is a way to make one. It never throws. */
export const feel = (kind: HapticKind): void => {
  if (!felt) return;
  try {
    void Promise.resolve(felt(kind)).catch(() => undefined);
  } catch {
    // A haptic that fails is not felt: nothing else happens.
  }
};
