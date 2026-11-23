import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText } from '@/components';
import { useT } from '@/i18n';
import { useTheme } from '@/theme';

export interface ExerciseOption {
  value: string;
  label: string;
}

export interface ExerciseSelectorProps {
  label: string;
  options: readonly ExerciseOption[];
  value: string;
  onChange: (value: string) => void;
  testID?: string;
}

/** Collapsible single-choice list (radio semantics, check icon — not colour only, NFR-6). */
export function ExerciseSelector({ label, options, value, onChange, testID }: ExerciseSelectorProps) {
  const t = useT();
  const { colors, spacing, minTouch, radii } = useTheme();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value)?.label ?? '';
  return (
    <View style={{ gap: spacing.xs }}>
      <Pressable
        testID={testID}
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current}`}
        accessibilityHint={t('stats.exerciseSelectHint')}
        accessibilityState={{ expanded: open }}
        style={[styles.row, { minHeight: minTouch, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: spacing.md }]}
      >
        <View style={styles.text}>
          <AppText variant="caption" tone="muted">
            {label}
          </AppText>
          <AppText variant="bodyStrong">{current}</AppText>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
      </Pressable>
      {open ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={t('stats.chooseExercise')}>
          {options.map((o) => {
            const selected = o.value === value;
            return (
              <Pressable
                key={o.value}
                testID={testID ? `${testID}-option-${o.value}` : undefined}
                accessibilityRole="radio"
                accessibilityLabel={o.label}
                accessibilityState={{ selected, checked: selected }}
                onPress={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                style={[styles.row, { minHeight: minTouch, paddingHorizontal: spacing.md, gap: spacing.sm }]}
              >
                <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={20} color={selected ? colors.primary : colors.textMuted} />
                <AppText variant={selected ? 'bodyStrong' : 'body'} style={styles.text}>
                  {o.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { flex: 1 },
});
