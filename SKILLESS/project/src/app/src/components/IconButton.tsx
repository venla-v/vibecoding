import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/theme';

export interface IconButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  /** Required: icon-only controls need a screen reader label (NFR-6). */
  accessibilityLabel: string;
  onPress: () => void;
  tone?: 'default' | 'primary' | 'danger';
  disabled?: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Icon-only button with a 48x48 touch target. */
export function IconButton({ icon, accessibilityLabel, onPress, tone = 'default', disabled, size = 24, style, testID }: IconButtonProps) {
  const { colors, minTouch, radii } = useTheme();
  const color = tone === 'primary' ? colors.primary : tone === 'danger' ? colors.danger : colors.text;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={4}
      style={({ pressed }) => [
        { width: minTouch, height: minTouch, alignItems: 'center', justifyContent: 'center', borderRadius: radii.pill },
        { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 },
        style,
      ]}
    >
      <Ionicons name={icon} size={size} color={color} />
    </Pressable>
  );
}
