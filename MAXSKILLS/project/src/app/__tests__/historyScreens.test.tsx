import { fireEvent, render, screen } from '@testing-library/react-native';
import { BUILT_IN_EXERCISES, createTemplate, finishWorkout, startWorkout, type WorkoutSession } from '@workout/core';
import * as confirm from '../src/components/confirmAction';
import { AppDataProvider } from '../src/data/AppDataContext';
import { Repository } from '../src/data/repository';
import { createMemoryStorage, type KeyValueStorage } from '../src/data/storage';
import ExerciseHistoryScreen from '../src/screens/history/ExerciseHistoryScreen';
import HistoryListScreen from '../src/screens/history/HistoryListScreen';
import SessionDetailScreen from '../src/screens/history/SessionDetailScreen';

const bench = BUILT_IN_EXERCISES.find((e) => e.name === 'Bench Press')!;
const nav = () => ({ navigate: jest.fn(), goBack: jest.fn() }) as any;
const wrap = (el: React.ReactElement, storage: KeyValueStorage) => render(<AppDataProvider storage={storage}>{el}</AppDataProvider>);
const answer = (v: boolean) => jest.spyOn(confirm, 'confirmAction').mockResolvedValue(v);

function bench3(id: string, daysAgo: number, weightKg: number, templateId?: string): WorkoutSession {
  const s = startWorkout({ exercises: [], history: [], now: () => new Date(Date.now() - daysAgo * 864e5) });
  s.id = id;
  s.templateId = templateId;
  s.exercises = [{ id: `${id}e`, exerciseId: bench.id, exerciseName: bench.name, sets: [1, 2, 3].map((i) => ({ id: `${id}s${i}`, reps: 5, weightKg, completed: true })) }];
  return finishWorkout(s, () => new Date(Date.now() - daysAgo * 864e5 + 3600e3));
}
async function seed(storage: KeyValueStorage, sessions: WorkoutSession[]) {
  const r = await Repository.load(storage);
  await r.upsertMany('sessions', sessions);
}

afterEach(() => jest.restoreAllMocks());

describe('history list', () => {
  it('shows finished sessions newest first, hides active and deleted, opens detail', async () => {
    const storage = createMemoryStorage();
    const tpl = createTemplate('Push day', [bench.id]);
    const active = startWorkout({ exercises: [], history: [] });
    active.id = 'act';
    await seed(storage, [bench3('old', 10, 80), bench3('new', 1, 100, tpl.id), { ...bench3('gone', 2, 90), deleted: true }, active]);
    await (await Repository.load(storage)).upsertMany('templates', [tpl]);
    const navigation = nav();
    await wrap(<HistoryListScreen navigation={navigation} route={{} as any} />, storage);
    const rows = await screen.findAllByRole('button', { name: /^Open workout/ });
    expect(rows).toHaveLength(2);
    expect(rows[0].props.accessibilityLabel).toMatch(/Push day/);
    expect(rows[1].props.accessibilityLabel).toMatch(/Workout/);
    expect(screen.getAllByText(/1 exercise/).length).toBe(2);
    expect(screen.getAllByText(/3 sets/).length).toBe(2);
    await fireEvent.press(rows[0]);
    expect(navigation.navigate).toHaveBeenCalledWith('SessionDetail', { sessionId: 'new' });
  });

  it('shows an empty state', async () => {
    await wrap(<HistoryListScreen navigation={nav()} route={{} as any} />, createMemoryStorage());
    expect(await screen.findByText(/No workouts yet/)).toBeTruthy();
  });
});

describe('session detail', () => {
  const route = { params: { sessionId: 's1' } } as any;

  it('shows sets in the user unit and links to exercise history', async () => {
    const storage = createMemoryStorage();
    await seed(storage, [bench3('s1', 1, 100)]);
    const r = await Repository.load(storage);
    await r.upsertMany('settings', [{ ...r.getSettings(), unit: 'lb' }]);
    const navigation = nav();
    await wrap(<SessionDetailScreen navigation={navigation} route={route} />, storage);
    expect((await screen.findAllByText(/5 × 220\.5 lb/)).length).toBe(3);
    expect(screen.getByText(/1 h 00 min/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Exercise history: Bench Press' }));
    expect(navigation.navigate).toHaveBeenCalledWith('ExerciseHistory', { exerciseId: bench.id });
  });

  it('edits a set, adds and removes sets, changes the note, and saves', async () => {
    const storage = createMemoryStorage();
    await seed(storage, [bench3('s1', 1, 100)]);
    await wrap(<SessionDetailScreen navigation={nav()} route={route} />, storage);
    await fireEvent.press(await screen.findByRole('button', { name: 'Edit workout' }));
    await fireEvent.changeText(screen.getByLabelText('Set 1 reps, Bench Press'), '8');
    await fireEvent.changeText(screen.getByLabelText('Set 1 weight (kg), Bench Press'), '62,5');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete set 3, Bench Press' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Add set, Bench Press' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Add set, Bench Press' }));
    await fireEvent.changeText(screen.getByLabelText('Workout note'), 'Edited');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
    const s = (await Repository.load(storage)).get('sessions', 's1')!;
    expect(s.exercises[0].sets.map((x) => [x.reps, x.weightKg])).toEqual([[8, 62.5], [5, 100], [5, 100], [5, 100]]);
    expect(s.note).toBe('Edited');
    expect(await screen.findByRole('button', { name: 'Edit workout' })).toBeTruthy();
  });

  it('cancel discards edits', async () => {
    const storage = createMemoryStorage();
    await seed(storage, [bench3('s1', 1, 100)]);
    await wrap(<SessionDetailScreen navigation={nav()} route={route} />, storage);
    await fireEvent.press(await screen.findByRole('button', { name: 'Edit workout' }));
    await fireEvent.changeText(screen.getByLabelText('Set 1 reps, Bench Press'), '9');
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel editing' }));
    expect((await Repository.load(storage)).get('sessions', 's1')!.exercises[0].sets[0].reps).toBe(5);
    expect(screen.queryByLabelText('Set 1 reps, Bench Press')).toBeNull();
  });

  it('delete asks first, then removes the workout and goes back', async () => {
    const storage = createMemoryStorage();
    await seed(storage, [bench3('s1', 1, 100)]);
    const navigation = nav();
    await wrap(<SessionDetailScreen navigation={navigation} route={route} />, storage);
    const button = await screen.findByRole('button', { name: 'Delete workout' });
    answer(false);
    await fireEvent.press(button);
    expect((await Repository.load(storage)).get('sessions', 's1')).toBeTruthy();
    answer(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Delete workout' }));
    expect((await Repository.load(storage)).get('sessions', 's1')).toBeUndefined();
    expect(navigation.goBack).toHaveBeenCalled();
  });
});

describe('exercise history', () => {
  it('lists every session with the exercise, newest first, with bests', async () => {
    const storage = createMemoryStorage();
    await seed(storage, [bench3('a', 10, 80), bench3('b', 1, 100)]);
    await wrap(<ExerciseHistoryScreen navigation={nav()} route={{ params: { exerciseId: bench.id } } as any} />, storage);
    expect(await screen.findByText('Bench Press')).toBeTruthy();
    expect(screen.getAllByText(/Best set: 5 × /)).toHaveLength(2);
    expect(screen.getByText(/All-time best e1RM: 116\.67 kg/)).toBeTruthy();
    expect(screen.getAllByText(/Best e1RM/)).toHaveLength(2);
  });

  it('still works when the exercise record was deleted', async () => {
    const storage = createMemoryStorage();
    const custom = { ...bench, id: 'custom-x', name: 'Zercher', builtIn: false, deleted: true };
    const s = bench3('a', 1, 50);
    s.exercises[0] = { ...s.exercises[0], exerciseId: 'custom-x', exerciseName: 'Zercher' };
    await seed(storage, [s]);
    await (await Repository.load(storage)).upsertMany('exercises', [custom as any]);
    await wrap(<ExerciseHistoryScreen navigation={nav()} route={{ params: { exerciseId: 'custom-x' } } as any} />, storage);
    expect(await screen.findByText('Zercher')).toBeTruthy();
    expect(screen.getAllByText(/Best set/)).toHaveLength(1);
  });
});
