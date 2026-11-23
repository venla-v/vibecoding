import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { MIN_TOUCH, spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  /** Accessible name; defaults to `label`. */
  accessibilityLabel?: string;
}

export interface ExerciseChoiceChipsProps<T extends string> {
  options: readonly ChoiceOption<T>[];
  selected: T;
  onSelect: (value: T) => void;
  /** Accessible name for the whole group (e.g. "Filter by muscle group"). */
  label: string;
  /** Horizontal scroll (filter bar) or wrapping rows (form). Default: wrap. */
  layout?: 'scroll' | 'wrap';
  testID?: string;
}

/**
 * Single-select chip group (muscle-group filter, muscle/equipment choice in the custom exercise
 * form). Selection is shown by a filled background AND a check mark plus accessibilityState,
 * so it is not conveyed by colour alone (NFR-6). Chips are >= 48dp (NFR-2).
 */
export function ExerciseChoiceChips<T extends string>({ options, selected, onSelect, label, layout = 'wrap', testID }: ExerciseChoiceChipsProps<T>) {
  const { colors } = useTheme();
  const chips = options.map((o) => {
    const isSel = o.value === selected;
    return (
      <Pressable
        key={o.value}
        testID={testID ? `${testID}-${o.value}` : undefined}
        accessibilityRole="button"
        accessibilityLabel={o.accessibilityLabel ?? o.label}
        accessibilityState={{ selected: isSel }}
        onPress={() => onSelect(o.value)}
        style={({ pressed }) => [
          styles.chip,
          {
            backgroundColor: isSel ? colors.primary : colors.secondary,
            borderColor: colors.border,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <AppText style={{ color: isSel ? colors.onPrimary : colors.onSecondary, fontWeight: isSel ? '700' : '400' }}>
          {isSel ? `✓ ${o.label}` : o.label}
        </AppText>
      </Pressable>
    );
  });
  return (
    <View accessibilityLabel={label} testID={testID}>
      {layout === 'scroll' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {chips}
        </ScrollView>
      ) : (
        <View style={[styles.row, styles.wrap]}>{chips}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.xs },
  wrap: { flexWrap: 'wrap' },
  chip: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    paddingHorizontal: spacing.md,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
