import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { ActivityIndicator, Pressable, type GestureResponderEvent, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay } from 'react-native-reanimated';
import { feel } from './feel';
import { motion } from './generated/tokens';
import { IconHostProvider, isOn, useHostFor } from './icon-host';
import { Mark, TICK } from './marks';
import { ms, timing, withFluxSpring } from './motion';
import { useAsyncPress, usePending } from './pending';
import { presence } from './presence';
import { usePress } from './press';
import { Text } from './Text';
import { useTheme, type Theme } from './theme';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style' | 'ref' | 'onPress'> {
  /** If it returns a promise, the button waits for it: it fills from where it was pressed and takes no other press. */
  onPress?: (event: GestureResponderEvent) => void | Promise<unknown>;
  children: ReactNode;
  /** Default: 'secondary'. */
  variant?: ButtonVariant;
  /** Default: 'md'. */
  size?: ButtonSize;
  /** It is working: it shows a spinner, says so to a screen reader and takes no press. */
  busy?: boolean;
  /** When what its press returns is fulfilled, a tick is drawn where its text was, and the text comes back; if it fails, the text shakes once. */
  feedback?: boolean;
  style?: StyleProp<ViewStyle>;
  ref?: Ref<ComponentRef<typeof Pressable>>;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** The surface, the ink and the edge of a variant, and the box of a size: only tokens. */
export function buttonStyle(theme: Theme, variant: ButtonVariant = 'secondary', size: ButtonSize = 'md'): { box: ViewStyle; ink: string; slop: number } {
  const c = theme.color;
  const [surface, ink, edge] = {
    primary: [c['button.bg'], c['button.fg'], 'transparent'],
    secondary: [c['surface.raised'], c['text.default'], c['border.control']],
    ghost: ['transparent', c['text.default'], 'transparent'],
    danger: [c['state.danger.subtle'], c['state.danger.text'], 'transparent'],
  }[variant] as [string, string, string];
  const height = theme.size[`control.h.${size}`];
  return {
    box: {
      // A minimum, not a height: the text grows with the system's text size.
      minHeight: height,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: theme.size['space.2'],
      paddingHorizontal: theme.size['pad.control-x'],
      borderWidth: 1,
      borderColor: edge,
      borderRadius: theme.size['button.radius'],
      backgroundColor: surface,
    },
    ink,
    // A small button is still a target of target.min: the rest is around it.
    slop: Math.max(0, (theme.size['target.min'] - height) / 2),
  };
}

/** A button with the variants and sizes of the web; pressed, it gives on the snappy spring. */
export function Button({ children, variant = 'secondary', size = 'md', busy = false, feedback = false, disabled, style, onPress, onPressIn, onPressOut, onLayout, onFocus, onBlur, ...rest }: ButtonProps) {
  const theme = useTheme();
  const { box, ink, slop } = buttonStyle(theme, variant, size);
  const answer = useFeedback(feedback);
  const [waiting, run, failed] = useAsyncPress(onPress, answer.ended);
  const pending = usePending(waiting, ink, failed);
  const off = !!disabled || busy || waiting;
  const press = usePress({ onPressIn, onPressOut });
  // An icon inside is open with the button, and is pushed when it is pressed.
  const icons = useHostFor(isOn(rest), ink);
  const { layout, ...coming } = presence();
  // With a keyboard or a remote: a ring around it, drawn outside so that nothing moves.
  const [focused, setFocused] = useState(false);
  const ring: ViewStyle | null = focused ? { outlineStyle: 'solid', outlineWidth: theme.size['focus.width'], outlineOffset: theme.size['focus.offset'], outlineColor: theme.color['focus.ring'] } : null;
  return (
    <AnimatedPressable
      role="button"
      hitSlop={slop}
      {...rest}
      disabled={off}
      aria-disabled={off}
      aria-busy={busy || waiting}
      onPress={(e) => {
        icons.push('press');
        run(e);
      }}
      onLayout={(e) => {
        pending.onLayout(e);
        onLayout?.(e);
      }}
      onPressIn={(e) => {
        pending.onPressIn(e);
        press.onPressIn(e);
      }}
      onPressOut={press.onPressOut}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      style={[box, { overflow: 'hidden' }, disabled ? { opacity: 0.5 } : null, ring, style, press.style]}
    >
      {pending.fill}
      {busy && (
        <Animated.View {...coming}>
          <ActivityIndicator size="small" color={ink} />
        </Animated.View>
      )}
      {/* The label makes room for the spinner by gliding, not by jumping; an icon and its text sit in a row. */}
      {feedback && <Mark testID="feedback" segments={TICK} shown={answer.done} size={theme.size['icon.md']} color={ink} style={{ position: 'absolute' }} />}
      <Animated.View layout={layout} style={[{ flexDirection: 'row', alignItems: 'center', gap: theme.size['space.2'] }, feedback ? answer.label : null]}>
        <IconHostProvider host={icons.host}>
          {typeof children === 'string' ? (
            <Text variant="label" style={{ color: ink }}>
              {children}
            </Text>
          ) : (
            children
          )}
        </IconHostProvider>
      </Animated.View>
    </AnimatedPressable>
  );
}

/**
 * Done: the text goes (fast), then a tick is drawn (snappy) and stays for `slow`; it is unwritten (snappy) and the
 * text comes back (fast, after `normal`). Failed:
 * the text is pushed sideways and the bouncy spring brings it back, once. (SPEC §15.14)
 */
function useFeedback(on: boolean) {
  const reduced = useReducedMotion();
  const [done, setDone] = useState(false);
  const seen = useSharedValue(1);
  const x = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const ended = (failed: boolean): void => {
    if (!on) return;
    if (failed) {
      feel('error');
      if (!reduced) x.value = withFluxSpring(0, { ...motion.spring.bouncy, velocity: 160 });
      return;
    }
    feel('success');
    seen.value = timing(0, 'fast');
    clearTimeout(timer.current);
    // The tick is written once the text has gone, and unwritten before it comes back: never both at once.
    timer.current = setTimeout(() => {
      setDone(true);
      timer.current = setTimeout(() => {
        setDone(false);
        seen.value = withDelay(ms(motion.duration.normal), timing(1, 'fast'));
      }, ms(motion.duration.normal + motion.duration.slow));
    }, ms(motion.duration.fast));
  };
  const label = useAnimatedStyle(() => ({ opacity: seen.value, transform: [{ translateX: x.value }] }));
  return { done, label, ended };
}
