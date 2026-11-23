import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  /** Longer screen reader label (defaults to label). */
  accessibilityLabel?: string;
}

export interface SegmentedControlProps<T extends string> {
  /** Group label for screen readers. */
  label: string;
  options: ReadonlyArray<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  testID?: string;
}

/**
 * Single-choice segmented control. Selection is shown by fill, bold text AND a check icon,
 * so meaning is not carried by colour alone (NFR-6); exposed as radio buttons to screen readers.
 */
export function SegmentedControl<T extends string>({ label, options, value, onChange, testID }: SegmentedControlProps<T>) {
  const { colors, radii, minTouch, spacing } = useTheme();
  return (
    <View
      testID={testID}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.row, { borderColor: colors.border, borderRadius: radii.md }]}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            testID={testID ? `${testID}-${o.value}` : undefined}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityLabel={o.accessibilityLabel ?? o.label}
            accessibilityState={{ selected, checked: selected }}
            style={[
              styles.segment,
              {
                minHeight: minTouch,
                paddingHorizontal: spacing.sm,
                backgroundColor: selected ? colors.primary : 'transparent',
              },
            ]}
          >
            {selected ? <Ionicons name="checkmark" size={18} color={colors.onPrimary} /> : null}
            <AppText
              variant={selected ? 'bodyStrong' : 'body'}
              style={{ color: selected ? colors.onPrimary : colors.text }}
              numberOfLines={1}
            >
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', borderWidth: 1, overflow: 'hidden' },
  segment: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
});
