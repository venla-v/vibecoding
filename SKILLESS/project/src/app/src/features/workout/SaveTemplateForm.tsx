import { useState } from 'react';
import { View } from 'react-native';
import { Button, TextField, useToast } from '@/components';
import { errorMessage, useT } from '@/i18n';
import { useAppActions } from '@/store';

/** Name field + save button that turns a workout into a new template (FR-14). */
export function SaveTemplateForm({ sessionId, defaultName, onSaved }: { sessionId: string; defaultName: string; onSaved?: () => void }) {
  const t = useT();
  const actions = useAppActions();
  const toast = useToast();
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string | undefined>();

  const save = () => {
    try {
      const tpl = actions.saveWorkoutAsTemplate(sessionId, name);
      setError(undefined);
      toast.show({ message: t('workout.templateSaved', { name: tpl.name }) });
      onSaved?.();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <TextField
        testID="template-name-input"
        label={t('workout.templateName')}
        value={name}
        onChangeText={(v) => {
          setName(v);
          setError(undefined);
        }}
        maxLength={100}
        error={error}
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <Button testID="template-save" label={t('workout.saveAsTemplate')} icon="bookmark-outline" onPress={save} />
    </View>
  );
}
