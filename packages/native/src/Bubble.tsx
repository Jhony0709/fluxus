/**
 * A message of a chat: on the side of who wrote it, never wider than most of the screen, with who above and
 * when below. A plain view: a chat has many, and one that arrives is wrapped in `Appear`. With `status`, one's
 * own says how it went: sending, sent (a tick is written), read (a second one), failed (it shakes once).
 * (SPEC §15.10, §15.14)
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { motion } from './generated/tokens';
import { BANG, Mark, TICK } from './marks';
import { withFluxSpring } from './motion';
import { Text } from './Text';
import { useTheme } from './theme';

export type BubbleStatus = 'sending' | 'sent' | 'read' | 'failed';

export interface BubbleProps extends Omit<ViewProps, 'style'> {
  /** 'start': what arrives. 'end': one's own. */
  side: 'start' | 'end';
  /** Who wrote it, above. */
  author?: string;
  /** When, or whether it was read, below. Say the status in it too: the mark is not read out. */
  meta?: string;
  /** How a message of one's own went. With it, the bubble is animated; without, a plain view. */
  status?: BubbleStatus;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** How much of the width it may take. */
const WIDEST = '88%';

export function Bubble({ side, author, meta, status, children, style, ...rest }: BubbleProps) {
  const theme = useTheme();
  const own = side === 'end';
  const radius = theme.size['radius.card'];
  const corner = theme.size['radius.1'];
  const box: StyleProp<ViewStyle> = [
    { alignSelf: own ? 'flex-end' : 'flex-start', maxWidth: WIDEST, gap: theme.size['space.1'], padding: theme.size['space.3'], borderWidth: 1, borderRadius: radius },
    // The corner of its side is tighter: it says whose it is without a tail.
    own ? { borderBottomEndRadius: corner, borderColor: 'transparent', backgroundColor: theme.color['accent.subtle'] } : { borderBottomStartRadius: corner, borderColor: theme.color['border.default'], backgroundColor: theme.color['surface.raised'] },
    style,
  ];
  const body = (
    <>
      {author !== undefined && (
        <Text variant="caption" weight="medium" tone="muted">
          {author}
        </Text>
      )}
      {typeof children === 'string' ? <Text>{children}</Text> : children}
    </>
  );
  if (status === undefined) {
    return (
      <View {...rest} style={box}>
        {body}
        {meta !== undefined && (
          <Text variant="caption" tone="muted" style={{ alignSelf: 'flex-end' }}>
            {meta}
          </Text>
        )}
      </View>
    );
  }
  return (
    <Shaken {...rest} status={status} style={box}>
      {body}
      <View style={{ alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: theme.size['space.1'] }}>
        {meta !== undefined && (
          <Text variant="caption" tone="muted">
            {meta}
          </Text>
        )}
        <StatusMark status={status} />
      </View>
    </Shaken>
  );
}

/** It shakes once when it fails: pushed sideways, brought back by the bouncy spring. */
function Shaken({ status, style, children, ...rest }: ViewProps & { status: BubbleStatus }) {
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  const was = useRef(status);
  useEffect(() => {
    if (status === 'failed' && was.current !== 'failed' && !reduced) x.value = withFluxSpring(0, { ...motion.spring.bouncy, velocity: 160 });
    was.current = status;
  }, [status, reduced, x]);
  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <Animated.View {...rest} style={[style, shake]}>
      {children}
    </Animated.View>
  );
}

/** Sending: a ring, still. Sent: a tick is written. Read: a second one. Failed: an exclamation. */
function StatusMark({ status }: { status: BubbleStatus }) {
  const theme = useTheme();
  const side = theme.size['icon.sm'];
  const ink = theme.color['text.muted'];
  return (
    <View style={{ width: side * 1.4, height: side }}>
      {status === 'sending' && <View testID="status-sending" style={{ position: 'absolute', left: side * 0.2, top: side * 0.2, width: side * 0.6, height: side * 0.6, borderRadius: side, borderWidth: 1.5, borderColor: ink }} />}
      <Mark testID="status-sent" segments={TICK} shown={status === 'sent' || status === 'read'} size={side} color={ink} style={{ position: 'absolute' }} />
      <Mark testID="status-read" segments={TICK} shown={status === 'read'} size={side} color={ink} style={{ position: 'absolute', left: side * 0.4 }} />
      <Mark testID="status-failed" segments={BANG} shown={status === 'failed'} size={side} color={theme.color['state.danger.text']} style={{ position: 'absolute', left: side * 0.2 }} />
    </View>
  );
}
