/**
 * `Success`, of the `icon` entry: a tick drawn inside a circle, as it comes. «Tema completado», «Solicitud
 * habilitada», «Pago enviado». It grows on the bouncy spring while the `check` icon goes from `off` to rest: the
 * circle is drawn, then the tick. With haptics registered (`enableHaptics`), it is felt when the tick is there.
 * (SPEC §15.14)
 */
import { useEffect, useState } from 'react';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { check } from '@fluxus-ui/icons';
import { feel } from './feel';
import { motion } from './generated/tokens';
import { Icon } from './icon';
import { ms, spring } from './motion';
import { useTheme } from './theme';

export interface SuccessProps {
  /** What went well, for a screen reader. */
  label: string;
  /** Points. Default: 64. */
  size?: number;
  /** Default: the solid colour of success. */
  color?: string;
  /** When the tick is there: after `slow`. */
  onShown?: () => void;
  testID?: string;
}

export function Success({ label, size = 64, color, onShown, testID }: SuccessProps) {
  const theme = useTheme();
  const [state, setState] = useState<'off' | 'rest'>('off');
  const grow = useSharedValue(0.6);
  useEffect(() => {
    setState('rest');
    grow.value = spring(1, 'bouncy');
    const timer = setTimeout(() => {
      feel('success');
      onShown?.();
    }, ms(motion.duration.slow));
    return () => clearTimeout(timer);
    // Once, as it comes.
  }, []);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: grow.value }] }));
  return (
    <Animated.View testID={testID} accessible role="img" aria-label={label} style={[{ alignSelf: 'center' }, style]}>
      <Icon icon={check} state={state} size={size} color={color ?? theme.color['state.success.solid']} />
    </Animated.View>
  );
}
