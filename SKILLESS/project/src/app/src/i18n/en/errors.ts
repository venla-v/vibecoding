/** User-facing messages for error codes (core `CoreValidationError.code` and app store errors). */
export default {
  NAME_REQUIRED: 'Please enter a name.',
  DUPLICATE_NAME: 'That name is already used.',
  INVALID_MUSCLE_GROUP: 'Please choose a muscle group.',
  NOT_FOUND: 'This item no longer exists.',
  BUILT_IN_READONLY: 'Built-in exercises cannot be changed.',
  INVALID_INDEX: 'That position is not valid.',
  INVALID_VALUE: 'Please enter a valid value.',
  ALREADY_FINISHED: 'This workout is already finished.',
  DELETED: 'This item was deleted.',
  ACTIVE_WORKOUT_EXISTS: 'A workout is already in progress. Finish or discard it first.',
  NO_ACTIVE_WORKOUT: 'There is no active workout.',
  NOT_LOADED: 'Your data is still loading.',
  unknown: 'Something went wrong.',
} as const;
