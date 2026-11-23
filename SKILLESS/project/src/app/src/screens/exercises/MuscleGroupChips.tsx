import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { MUSCLE_GROUPS, type MuscleGroup } from '@workout/core';
import { AppText } from '@/components';
import { useT } from '@/i18n';
import { useTheme } from '@/theme';

export interface MuscleGroupChipsProps {
  /** Group label for screen readers. */
  label: string;
  value: MuscleGroup | null;
  onChange: (value: MuscleGroup | null) => void;
  /** Show an "All" chip (value null) first. */
  includeAll?: boolean;
  testID?: string;
}

/**
 * Horizontally scrolling single-choice chips for the 10 muscle groups (too many for a
 * SegmentedControl). Selection is shown by fill, bold text and a check icon (not colour alone,
 * NFR-6) and exposed as radio buttons; each chip is >= 48dp high (NFR-2).
 */
export function MuscleGroupChips({ label, value, onChange, includeAll, testID }: MuscleGroupChipsProps) {
  const t = useT();
  const { colors, radii, spacing, minTouch } = useTheme();
  const options: Array<{ key: string; value: MuscleGroup | null; label: string }> = [
    ...(includeAll ? [{ key: 'all', value: null, label: t('exercises.allGroups') }] : []),
    ...MUSCLE_GROUPS.map((g) => ({ key: g.id, value: g.id, label: t(`exercises.muscleGroups.${g.id}`) })),
  ];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <View testID={testID} accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.row, { gap: spacing.sm }]}>
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <Pressable
              key={o.key}
              testID={testID ? `${testID}-${o.key}` : undefined}
              onPress={() => onChange(o.value)}
              accessibilityRole="radio"
              accessibilityLabel={o.label}
              accessibilityState={{ selected, checked: selected }}
              style={[
                styles.chip,
                {
                  minHeight: minTouch,
                  paddingHorizontal: spacing.md,
                  borderRadius: radii.pill,
                  borderColor: selected ? colors.primary : colors.border,
                  backgroundColor: selected ? colors.primary : 'transparent',
                },
              ]}
            >
              {selected ? <Ionicons name="checkmark" size={18} color={colors.onPrimary} /> : null}
              <AppText variant={selected ? 'bodyStrong' : 'body'} style={{ color: selected ? colors.onPrimary : colors.text }}>
                {o.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderWidth: 1 },
});
