/**
 * Marks drawn with views, without SVG, for the pieces of the main entry: a tick, a dash and an exclamation. Each
 * stroke is a bar that grows from where it starts, turned along it; the next one starts where it ends. Only
 * `transform` and `opacity` move. (SPEC §15.14)
 */
import { useEffect } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { spring } from './motion';

/** x1 y1 x2 y2, on the 16 × 16 grid of the icons. */
type Segment = readonly [number, number, number, number];

/** As the icon `tick`. */
export const TICK: readonly Segment[] = [
  [3.5, 8.5, 6.5, 11.5],
  [6.5, 11.5, 12.5, 4.5],
];
export const DASH: readonly Segment[] = [[4, 8, 12, 8]];
/** A bar, then its dot. */
export const BANG: readonly Segment[] = [
  [8, 3.5, 8, 9],
  [8, 12, 8, 12],
];

export interface MarkProps {
  segments: readonly Segment[];
  /** Drawn, or not; it draws and undraws on the snappy spring. */
  shown: boolean;
  /** Its side, in points. Default: 16. */
  size?: number;
  color: string;
  /** The width of its stroke, in points. Default: 1.5 of every 16. */
  stroke?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const length = ([x1, y1, x2, y2]: Segment): number => Math.hypot(x2 - x1, y2 - y1);

export function Mark({ segments, shown, size = 16, color, stroke, style, testID }: MarkProps) {
  const t = useSharedValue(shown ? 1 : 0);
  useEffect(() => {
    t.value = spring(shown ? 1 : 0, 'snappy');
  }, [shown, t]);
  // A dot has no length: it takes a share of the way as if it were a short stroke.
  const lengths = segments.map((s) => Math.max(length(s), 1));
  const total = lengths.reduce((a, b) => a + b, 0);
  let from = 0;
  return (
    <View testID={testID} aria-hidden pointerEvents="none" style={[{ width: size, height: size }, style]}>
      {segments.map((segment, i) => {
        const part = lengths[i]! / total;
        const bar = <Bar key={i} segment={segment} from={from} part={part} t={t} k={size / 16} h={stroke ?? (1.5 * size) / 16} color={color} />;
        from += part;
        return bar;
      })}
    </View>
  );
}

function Bar({ segment, from, part, t, k, h, color }: { segment: Segment; from: number; part: number; t: SharedValue<number>; k: number; h: number; color: string }) {
  const [x1, y1, x2, y2] = segment;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const grow = useAnimatedStyle(() => {
    const local = Math.min(1, Math.max(0, (t.value - from) / part));
    // Below 2 % it is not there: the spring that unwrites it swings past 0 and would show a sliver.
    return { opacity: local > 0.02 ? 1 : 0, transform: [{ rotate: `${angle}rad` }, { scaleX: Math.max(local, 0.001) }] };
  });
  // Round ends, as the stroke of the icons: the bar reaches half its width past each end.
  return (
    <Animated.View
      style={[
        { position: 'absolute', left: x1 * k - h / 2, top: y1 * k - h / 2, width: length(segment) * k + h, height: h, borderRadius: h / 2, backgroundColor: color, transformOrigin: [h / 2, h / 2, 0] },
        grow,
      ]}
    />
  );
}
