export type ValidationCode =
  | 'NAME_REQUIRED'
  | 'DUPLICATE_NAME'
  | 'INVALID_MUSCLE_GROUP'
  | 'NOT_FOUND'
  | 'BUILT_IN_READONLY'
  | 'INVALID_INDEX'
  | 'INVALID_VALUE'
  | 'ALREADY_FINISHED'
  | 'DELETED';

/** Thrown by core operations when input is invalid. `code` is stable for UI messages / i18n. */
export class CoreValidationError extends Error {
  readonly code: ValidationCode;
  constructor(code: ValidationCode, message?: string) {
    super(message ?? code);
    this.name = 'CoreValidationError';
    this.code = code;
  }
}
