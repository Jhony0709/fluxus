/**
 * A link in text: the colour of the accent, underlined, and a link for a screen reader. Alone it is pressed
 * with a target of 44 points; `inline`, it is part of a sentence. Pressed, it fades a little: nothing moves.
 * (SPEC §15.10)
 */
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Text, textStyle, type TextProps, type TextVariant } from './Text';
import { useTheme } from './theme';

export interface LinkProps extends Omit<TextProps, 'onPress' | 'style' | 'role'> {
  children: ReactNode;
  /** An address the system opens. For the browser of the app, or a screen of the app, use `onPress`. */
  href?: string;
  onPress?: () => void;
  /** Inside a sentence: a nested text, with the line it is in. Default: false, an element of its own. */
  inline?: boolean;
  /** Default: 'body'. */
  variant?: TextVariant;
  /** The style of the text. */
  style?: StyleProp<TextStyle>;
}

export function Link({ children, href, onPress, inline = false, variant, style, testID, ...rest }: LinkProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const go = (): void => {
    onPress?.();
    if (href) void Linking.openURL(href);
  };
  const ink: TextStyle = { color: theme.color['text.accent'], textDecorationLine: 'underline' };
  if (inline) {
    return (
      <Text role="link" suppressHighlighting variant={variant} testID={testID} {...rest} onPress={go} style={[ink, style]}>
        {children}
      </Text>
    );
  }
  // The text may be lower than a finger: the rest of the 44 points is around it, and takes no room.
  const slop = Math.max(0, (theme.size['target.min'] - (textStyle(theme, variant).lineHeight ?? 0)) / 2);
  const ring: ViewStyle | null = focused ? { outlineStyle: 'solid', outlineWidth: theme.size['focus.width'], outlineOffset: theme.size['focus.offset'], outlineColor: theme.color['focus.ring'] } : null;
  return (
    // In a column it would be as wide as the column, and pressed where there is no text: it stays as wide as its text, in a row of its own.
    <View style={{ flexDirection: 'row' }}>
      <Pressable role="link" testID={testID} hitSlop={slop} onPress={go} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={({ pressed }) => [{ flexShrink: 1, borderRadius: theme.size['radius.1'], opacity: pressed ? 0.6 : 1 }, ring]}>
        <Text variant={variant} {...rest} style={[ink, style]}>
          {children}
        </Text>
      </Pressable>
    </View>
  );
}
