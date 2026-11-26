import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { BUILT_IN_EXERCISES, createTemplate, finishWorkout, startWorkout, type WorkoutSession } from '@workout/core';
import * as confirm from '../src/components/confirmAction';
import { AppDataProvider } from '../src/data/AppDataContext';
import { Repository, SETTINGS_ID } from '../src/data/repository';
import { createMemoryStorage, type KeyValueStorage } from '../src/data/storage';
import ActiveWorkoutScreen from '../src/screens/workout/ActiveWorkoutScreen';
import ExercisePickerScreen from '../src/screens/workout/ExercisePickerScreen';
import WorkoutHomeScreen from '../src/screens/workout/WorkoutHomeScreen';

const bench = BUILT_IN_EXERCISES.find((e) => e.name === 'Bench Press')!;
const nav = () => ({ navigate: jest.fn(), goBack: jest.fn() }) as any;
const wrap = (el: React.ReactElement, storage: KeyValueStorage) => render(<AppDataProvider storage={storage}>{el}</AppDataProvider>);
const reload = (s: KeyValueStorage) => Repository.load(s);
const answer = (v: boolean) => jest.spyOn(confirm, 'confirmAction').mockResolvedValue(v);
const active = (s: KeyValueStorage) => reload(s).then((r) => r.activeSession()!);

/** A finished bench session: 3 × 5 @ 100 kg, two days ago. */
function pastBench(): WorkoutSession {
  const s = startWorkout({ exercises: [], history: [], now: () => new Date(Date.now() - 2 * 864e5) });
  s.exercises = [{ id: 'pe', exerciseId: bench.id, exerciseName: bench.name, sets: [1, 2, 3].map((i) => ({ id: `p${i}`, reps: 5, weightKg: 100, completed: true })) }];
  return finishWorkout(s);
}
async function seed(storage: KeyValueStorage, sessions: WorkoutSession[], extra?: (r: Repository) => Promise<void>) {
  const r = await reload(storage);
  await r.upsertMany('sessions', sessions);
  await extra?.(r);
}
function activeBench(history: WorkoutSession[]) {
  const t = createTemplate('Push', [bench.id]);
  return startWorkout({ template: t, exercises: [bench], history });
}

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('workout home', () => {
  it('shows guidance and starts an empty workout (FR-7)', async () => {
    const storage = createMemoryStorage();
    const navigation = nav();
    await wrap(<WorkoutHomeScreen navigation={navigation} route={{} as any} />, storage);
    expect(await screen.findByText(/Start an empty workout/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Start empty workout' }));
    const s = await active(storage);
    expect(s.exercises).toEqual([]);
    expect(navigation.navigate).toHaveBeenCalledWith('ActiveWorkout');
  });

  it('starts from a template and then only offers resume (one active session)', async () => {
    const storage = createMemoryStorage();
    const t = createTemplate('Legs', [bench.id]);
    await seed(storage, [], (r) => r.upsertMany('templates', [t]));
    const navigation = nav();
    await wrap(<WorkoutHomeScreen navigation={navigation} route={{} as any} />, storage);
    await fireEvent.press(await screen.findByRole('button', { name: 'Start workout Legs' }));
    expect((await active(storage)).templateId).toBe(t.id);
    expect(await screen.findByRole('button', { name: 'Resume workout' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start empty workout' })).toBeNull();
    expect(screen.getByText(/1 exercise/)).toBeTruthy();
  });
});

describe('active workout', () => {
  it('logs a workout end to end: history, pre-fill, edit, new best, finish, save as template', async () => {
    const storage = createMemoryStorage();
    await seed(storage, [pastBench()]);
    const home = await wrap(<WorkoutHomeScreen navigation={nav()} route={{} as any} />, storage);
    await fireEvent.press(await screen.findByRole('button', { name: 'Start empty workout' }));
    await home.unmount();

    const navigation = nav();
    const aw = await wrap(<ActiveWorkoutScreen navigation={navigation} route={{} as any} />, storage);
    await fireEvent.press(await screen.findByRole('button', { name: 'Add exercise' }));
    expect(navigation.navigate).toHaveBeenCalledWith('ExercisePicker', { mode: 'workout' });
    await aw.unmount();
    const picker = await wrap(<ExercisePickerScreen navigation={nav()} route={{ params: { mode: 'workout' } } as any} />, storage);
    await fireEvent.press(await screen.findByRole('button', { name: /^Bench Press/ }));
    await picker.unmount();

    await wrap(<ActiveWorkoutScreen navigation={navigation} route={{} as any} />, storage);
    expect(await screen.findByText('Last time: 3 × 5 @ 100 kg')).toBeTruthy();
    expect(screen.getByLabelText('Set 1 reps, Bench Press').props.value).toBe('5');
    expect(screen.getByLabelText('Set 3 weight (kg), Bench Press').props.value).toBe('100');

    // invalid input: hint shown, stored value kept
    await fireEvent.changeText(screen.getByLabelText('Set 1 reps, Bench Press'), 'abc');
    expect(screen.getByText('Enter a whole number.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Set 1 weight (kg), Bench Press'), '-5');
    expect(screen.getByText('Enter a number, e.g. 62.5.')).toBeTruthy();
    let s = await active(storage);
    expect(s.exercises[0].sets[0]).toMatchObject({ reps: 5, weightKg: 100 });

    await fireEvent.changeText(screen.getByLabelText('Set 1 weight (kg), Bench Press'), '62,5');
    await fireEvent.changeText(screen.getByLabelText('Set 2 weight (kg), Bench Press'), '102.5');
    s = await active(storage);
    expect(s.exercises[0].sets.map((x) => x.weightKg)).toEqual([62.5, 102.5, 100]);

    // one tap logs a set; beating history shows a text badge
    const toggle = screen.getByRole('button', { name: 'Mark set 2 completed, Bench Press' });
    await fireEvent.press(toggle);
    expect((await active(storage)).exercises[0].sets[1].completed).toBe(true);
    expect(screen.getByText('New best: weight, e1RM')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mark set 2 completed, Bench Press' }).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Mark set 1 completed, Bench Press' }));
    expect(screen.getAllByText(/New best/)).toHaveLength(1);

    await fireEvent.press(screen.getByRole('button', { name: 'Add set, Bench Press' }));
    s = await active(storage);
    expect(s.exercises[0].sets).toHaveLength(4);
    expect(s.exercises[0].sets[3]).toMatchObject({ reps: 5, weightKg: 100, completed: false });
    await fireEvent.press(screen.getByRole('button', { name: 'Delete set 4, Bench Press' }));
    expect((await active(storage)).exercises[0].sets).toHaveLength(3);

    await fireEvent.changeText(screen.getByLabelText('Note for Bench Press'), 'Felt strong');
    await fireEvent.changeText(screen.getByLabelText('Workout note'), 'Good day');
    s = await active(storage);
    expect(s.exercises[0].note).toBe('Felt strong');
    expect(s.note).toBe('Good day');

    // finish with an uncompleted set asks first
    const spy = answer(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Finish workout' }));
    expect(spy).toHaveBeenCalledWith(expect.any(String), 'Some sets are not completed. Finish anyway?', expect.any(String));
    const r = await reload(storage);
    expect(r.activeSession()).toBeUndefined();
    const done = r.list('sessions').find((x) => x.id === s.id)!;
    expect(done.status).toBe('finished');
    expect(done.endedAt).toBeTruthy();

    // no template -> offer save as template
    await fireEvent.changeText(await screen.findByLabelText('Template name'), 'Bench day');
    await fireEvent.press(screen.getByRole('button', { name: 'Save as template' }));
    const tpl = (await reload(storage)).list('templates')[0];
    expect(tpl).toMatchObject({ name: 'Bench day', exercises: [{ exerciseId: bench.id, plannedSets: 3 }] });
    expect(navigation.navigate).toHaveBeenCalledWith('WorkoutHome');
  });

  it('moves and removes exercises (remove asks first)', async () => {
    const storage = createMemoryStorage();
    const squat = BUILT_IN_EXERCISES.find((e) => e.name === 'Squat')!;
    const s = startWorkout({ template: createTemplate('X', [bench.id, squat.id]), exercises: [bench, squat], history: [] });
    await seed(storage, [s]);
    await wrap(<ActiveWorkoutScreen navigation={nav()} route={{} as any} />, storage);
    await fireEvent.press(await screen.findByRole('button', { name: 'Move up Squat' }));
    expect((await active(storage)).exercises.map((e) => e.exerciseName)).toEqual(['Squat', 'Bench Press']);
    answer(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Squat' }));
    expect((await active(storage)).exercises).toHaveLength(2);
    answer(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Squat' }));
    expect((await active(storage)).exercises.map((e) => e.exerciseName)).toEqual(['Bench Press']);
    expect(screen.getByText('No previous results.')).toBeTruthy();
  });

  it('finishing a template workout with all sets done needs no confirm and no template prompt', async () => {
    const storage = createMemoryStorage();
    const s = activeBench([]);
    s.exercises[0].sets[0].completed = true;
    await seed(storage, [s]);
    const navigation = nav();
    const spy = answer(true);
    await wrap(<ActiveWorkoutScreen navigation={navigation} route={{} as any} />, storage);
    await fireEvent.press(await screen.findByRole('button', { name: 'Finish workout' }));
    expect(spy).not.toHaveBeenCalled();
    expect((await reload(storage)).list('sessions')[0].status).toBe('finished');
    expect(navigation.navigate).toHaveBeenCalledWith('WorkoutHome');
  });

  it('discards only after confirm (NFR-5)', async () => {
    const storage = createMemoryStorage();
    await seed(storage, [activeBench([])]);
    const navigation = nav();
    await wrap(<ActiveWorkoutScreen navigation={navigation} route={{} as any} />, storage);
    answer(false);
    await fireEvent.press(await screen.findByRole('button', { name: 'Discard workout' }));
    expect(await active(storage)).toBeTruthy();
    answer(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Discard workout' }));
    expect((await reload(storage)).activeSession()).toBeUndefined();
    expect(navigation.navigate).toHaveBeenCalledWith('WorkoutHome');
    expect(await screen.findByText('No active workout.')).toBeTruthy();
  });

  it('survives a restart: a fresh provider on the same storage resumes with sets intact (FR-13)', async () => {
    const storage = createMemoryStorage();
    const past = pastBench();
    await seed(storage, [past, activeBench([past])]);
    const first = await wrap(<ActiveWorkoutScreen navigation={nav()} route={{} as any} />, storage);
    await fireEvent.changeText(await screen.findByLabelText('Set 2 reps, Bench Press'), '7');
    await fireEvent.press(screen.getByRole('button', { name: 'Mark set 1 completed, Bench Press' }));
    await first.unmount();

    const home = await wrap(<WorkoutHomeScreen navigation={nav()} route={{} as any} />, createCopy(storage));
    expect(await screen.findByRole('button', { name: 'Resume workout' })).toBeTruthy();
    await home.unmount();
    await wrap(<ActiveWorkoutScreen navigation={nav()} route={{} as any} />, storage);
    expect((await screen.findByLabelText('Set 2 reps, Bench Press')).props.value).toBe('7');
    expect(screen.getByRole('button', { name: 'Mark set 1 completed, Bench Press' }).props.accessibilityState.selected).toBe(true);
  });

  it('elapsed time and rest timer: starts after completion, adjusts, skips, can be turned off (FR-11, FR-15)', async () => {
    jest.useFakeTimers();
    const storage = createMemoryStorage();
    const s = activeBench([pastBench()]);
    await seed(storage, [s]);
    await wrap(<ActiveWorkoutScreen navigation={nav()} route={{} as any} />, storage);
    await screen.findByText(/Elapsed/);
    await fireEvent.press(screen.getByRole('button', { name: 'Mark set 1 completed, Bench Press' }));
    expect(screen.getByText('Rest: 1:30')).toBeTruthy();
    await act(() => jest.advanceTimersByTimeAsync(15_000));
    expect(screen.getByText('Rest: 1:15')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Add 15 seconds rest' }));
    expect(screen.getByText('Rest: 1:30')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Skip rest' }));
    expect(screen.queryByText(/^Rest:/)).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Rest timer' }));
    expect((await reload(storage)).getSettings()).toMatchObject({ id: SETTINGS_ID, restTimerSeconds: 0 });
    await fireEvent.press(screen.getByRole('button', { name: 'Mark set 2 completed, Bench Press' }));
    expect(screen.queryByText(/^Rest:/)).toBeNull();
  });

  it('shows and accepts weights in lb but stores kg', async () => {
    const storage = createMemoryStorage();
    const past = pastBench();
    await seed(storage, [past, activeBench([past])], (r) => r.upsertMany('settings', [{ id: SETTINGS_ID, unit: 'lb', updatedAt: new Date().toISOString() }]));
    await wrap(<ActiveWorkoutScreen navigation={nav()} route={{} as any} />, storage);
    expect(await screen.findByText('Last time: 3 × 5 @ 220.5 lb')).toBeTruthy();
    expect(screen.getByLabelText('Set 1 weight (lb), Bench Press').props.value).toBe('220.5');
    await fireEvent.changeText(screen.getByLabelText('Set 1 weight (lb), Bench Press'), '225');
    expect((await active(storage)).exercises[0].sets[0].weightKg).toBeCloseTo(102.058, 3);
  });

  it('shows an empty state with a way back when there is no active workout', async () => {
    const navigation = nav();
    await wrap(<ActiveWorkoutScreen navigation={navigation} route={{} as any} />, createMemoryStorage());
    await fireEvent.press(await screen.findByRole('button', { name: 'Back' }));
    expect(navigation.navigate).toHaveBeenCalledWith('WorkoutHome');
  });
});

/** Same data, separate storage object: proves nothing lives only in React state. */
function createCopy(storage: KeyValueStorage): KeyValueStorage {
  return { getItem: (k) => storage.getItem(k), setItem: (k, v) => storage.setItem(k, v), removeItem: (k) => storage.removeItem(k) };
}
