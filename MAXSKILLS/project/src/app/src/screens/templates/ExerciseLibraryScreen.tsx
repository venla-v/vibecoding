import { ExerciseSearchList, Heading, Screen } from '../../components';
import { t } from '../../i18n';
import type { TemplatesScreenProps } from '../../navigation/types';

export default function ExerciseLibraryScreen(_props: TemplatesScreenProps<'ExerciseLibrary'>) {
  return (
    <Screen>
      <Heading>{t('templates.library.title')}</Heading>
      <ExerciseSearchList alwaysShowAdd allowDelete />
    </Screen>
  );
}
