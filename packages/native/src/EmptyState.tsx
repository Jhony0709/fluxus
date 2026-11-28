import { useEffect, type ReactNode } from 'react';
import { View, type ViewProps } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { spring } from './motion';
import { Text } from './Text';
import { useTheme } from './theme';

export interface EmptyStateProps extends ViewProps {
  title: string;
  /** What to do about it. */
  children?: ReactNode;
  /** A button under the text. */
  action?: ReactNode;
  /** Above the title: an icon, an image. It comes with a little gesture, once. */
  icon?: ReactNode;
}

/** There is nothing here, and what to do about it. (SPEC §15.14) */
export function EmptyState({ title, children, action, icon, style, ...rest }: EmptyStateProps) {
  const theme = useTheme();
  return (
    <View {...rest} style={[{ alignItems: 'center', gap: theme.size['space.2'], padding: theme.size['space.6'] }, style]}>
      {icon !== undefined && <Arriving>{icon}</Arriving>}
      <Text variant="title" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      {typeof children === 'string' ? (
        <Text tone="muted" style={{ textAlign: 'center' }}>
          {children}
        </Text>
      ) : (
        children
      )}
      {action !== undefined && <View style={{ marginBlockStart: theme.size['space.2'] }}>{action}</View>}
    </View>
  );
}

/** It rises 6 points and grows from 85 % as it comes, on the bouncy spring, once. */
function Arriving({ children }: { children: ReactNode }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = spring(1, 'bouncy');
  }, [t]);
  const come = useAnimatedStyle(() => ({ transform: [{ translateY: 6 * (1 - t.value) }, { scale: 0.85 + 0.15 * t.value }] }));
  return (
    <Animated.View testID="empty-icon" style={come}>
      {children}
    </Animated.View>
  );
}
