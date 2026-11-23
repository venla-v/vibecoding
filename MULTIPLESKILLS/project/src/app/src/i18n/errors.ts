import { RepoError } from '../data/repo';
import { t } from './index';

/** Translated message for a RepoError (or a generic one for anything else). */
export const errorMessage = (e: unknown) => (e instanceof RepoError ? t(`error.${e.code}` as const) : t('error.unknown'));
