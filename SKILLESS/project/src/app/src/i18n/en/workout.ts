/** Workout start / active workout / workout detail screens (FR-7..FR-20). */
export default {
  title: 'Workout',
  activeTitle: 'Active workout',
  detailTitle: 'Workout',
  defaultName: 'Workout',

  // Home (FR-7, FR-13)
  inProgress: 'Workout in progress',
  resume: 'Resume workout',
  resumeHint: 'Opens the workout you have not finished yet',
  startEmpty: 'Start empty workout',
  startEmptyHint: 'Starts a workout without a template; add exercises as you go',
  quickStart: 'Start from a template',
  startTemplateHint: 'Starts a workout from this template with your last values filled in',
  noTemplates: 'No templates yet. Create one in the Templates tab.',
  goToTemplates: 'Create a template',
  exerciseCount: { one: '{count} exercise', other: '{count} exercises' },
  progress: '{completed} of {total} sets done',
  elapsedLabel: 'Elapsed time {time}',

  // Active workout header
  noActive: 'No workout in progress',
  noActiveMessage: 'Start a workout from the Workout tab.',
  backToHome: 'Go to Workout',
  workoutNote: 'Workout note',
  workoutNotePlaceholder: 'How did it go?',
  finish: 'Finish workout',
  finishConfirmTitle: 'Finish workout?',
  finishConfirmMessage: 'The workout is saved to your history.',
  finishConfirmIncomplete: {
    one: '{count} set is not marked as done. It is saved as logged.',
    other: '{count} sets are not marked as done. They are saved as logged.',
  },
  finishConfirm: 'Finish',
  discard: 'Discard workout',
  discardConfirmTitle: 'Discard this workout?',
  discardConfirmMessage: 'Everything logged in this workout will be removed.',
  discarded: 'Workout discarded',

  // Exercises
  addExercise: 'Add exercise',
  emptyWorkout: 'No exercises yet',
  emptyWorkoutMessage: 'Add your first exercise to start logging sets.',
  moveUp: 'Move {name} up',
  moveDown: 'Move {name} down',
  removeExercise: 'Remove {name}',
  exerciseRemoved: '{name} removed',
  exerciseNote: 'Note for {name}',
  addNote: 'Add note',
  lastTime: 'Last time ({date}): {sets}',
  lastTimeNone: 'First time — no previous results',
  unknownExercise: 'Unknown exercise',

  // Sets
  setLabel: 'Set {n}',
  weightColumn: 'Weight',
  repsColumn: 'Reps',
  weightLabel: 'Set {n} weight',
  repsLabel: 'Set {n} reps',
  completedLabel: 'Set {n} done',
  completedState: 'Done',
  deleteSet: 'Delete set {n}',
  setDeleted: 'Set deleted',
  addSet: 'Add set',
  addSetHint: 'Adds a set with the values of the previous set',
  setSummary: '{weight} × {reps}',

  // PRs (FR-20)
  pr: 'PR',
  prLabel: 'Personal record: {kinds}',
  prKinds: {
    heaviestWeight: 'heaviest weight',
    mostRepsAtWeight: 'most reps at this weight',
    mostReps: 'most reps',
    bestEstimatedOneRm: 'best estimated 1RM',
    bestSetVolume: 'best set volume',
  },

  // Rest timer (FR-15)
  rest: 'Rest {time}',
  restLabel: 'Rest timer, {time} left',
  restSkip: 'Skip rest',
  restAdd: '+15 s',
  restAddLabel: 'Add 15 seconds of rest',
  restDone: 'Rest is over',

  // Save as template (FR-14)
  saveAsTemplate: 'Save as template',
  templateName: 'Template name',
  templateSaved: 'Template "{name}" saved',
  finishedTitle: 'Workout saved',
  finishedMessage: 'Duration {duration}. Save it as a template to repeat it later.',
  viewWorkout: 'View workout',
} as const;
