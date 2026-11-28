/**
 * `@fluxus-ui/native/haptics`: what the hand feels, with expo-haptics. Its own entry, so that an app without it does
 * not need the library. `enableHaptics()` registers it for the pieces of the main entry, which never import it:
 * a button that confirms, a switch, `Success`. (SPEC §15.14)
 */
import * as Haptics from 'expo-haptics';
import { setHaptics, type HapticKind } from './feel';

export type { HapticKind };

/** A haptic of the system. It resolves when it has been asked for, and never rejects: a phone without one feels nothing. */
export function haptic(kind: HapticKind): Promise<void> {
  const ask =
    kind === 'selection'
      ? Haptics.selectionAsync()
      : kind === 'light' || kind === 'medium'
        ? Haptics.impactAsync(kind === 'light' ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium)
        : Haptics.notificationAsync({ success: Haptics.NotificationFeedbackType.Success, warning: Haptics.NotificationFeedbackType.Warning, error: Haptics.NotificationFeedbackType.Error }[kind]);
  return ask.catch(() => undefined);
}

/** Once, at the root of the app: from then on the pieces of Fluxus are felt. It returns how to stop. */
export function enableHaptics(): () => void {
  setHaptics(haptic);
  return () => setHaptics(null);
}
