import { fireEvent, render, screen } from '@testing-library/react-native';
import { BUILT_IN_EXERCISES, finishWorkout, startWorkout, type WorkoutSession } from '@workout/core';
import * as confirm from '../src/components/confirmAction';
import { LineChart } from '../src/components/charts/LineChart';
import { AppDataProvider } from '../src/data/AppDataContext';
import { Repository } from '../src/data/repository';
import { createMemoryStorage, type KeyValueStorage } from '../src/data/storage';
import BodyweightScreen from '../src/screens/stats/BodyweightScreen';
import ExerciseProgressScreen from '../src/screens/stats/ExerciseProgressScreen';
import StatsHomeScreen from '../src/screens/stats/StatsHomeScreen';

const bench = BUILT_IN_EXERCISES.find((e) => e.name === 'Bench Press')!;
const squat = BUILT_IN_EXERCISES.find((e) => e.name.includes('Squat'))!;
const nav = () => ({ navigate: jest.fn(), goBack: jest.fn() }) as any;
const wrap = (el: React.ReactElement, storage: KeyValueStorage) => render(<AppDataProvider storage={storage}>{el}</AppDataProvider>);

function session(id: string, daysAgo: number, weightKg: number, ex = bench): WorkoutSession {
  const at = (ms: number) => () => new Date(Date.now() - daysAgo * 864e5 + ms);
  const s = startWorkout({ exercises: [], history: [], now: at(0) });
  s.id = id;
  s.exercises = [{ id: `${id}e`, exerciseId: ex.id, exerciseName: ex.name, sets: [1, 2, 3].map((i) => ({ id: `${id}s${i}`, reps: 5, weightKg, completed: true })) }];
  return finishWorkout(s, at(3600e3));
}
async function seed(storage: KeyValueStorage, sessions: WorkoutSession[], unit?: 'lb') {
  const r = await Repository.load(storage);
  await r.upsertMany('sessions', sessions);
  if (unit) await r.upsertMany('settings', [{ ...r.getSettings(), unit }]);
}

afterEach(() => jest.restoreAllMocks());

describe('stats home', () => {
  it('shows workout counts and changes them with the range', async () => {
    const storage = createMemoryStorage();
    await seed(storage, [session('a', 1, 80), session('b', 100, 70, squat), session('c', 400, 60)]);
    await wrap(<StatsHomeScreen navigation={nav()} route={{} as any} />, storage);
    await fireEvent.press(await screen.findByRole('button', { name: 'Week' }));
    expect(screen.getByText('Workouts in this period: 1')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Week' }).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Year' }));
    expect(screen.getByText('Workouts in this period: 2')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'All time' }));
    expect(screen.getByText('Workouts in this period: 3')).toBeTruthy();
    expect(screen.getByLabelText(/^Workouts per month/)).toBeTruthy();
    expect(screen.getByLabelText(/^Workout duration/)).toBeTruthy();
  });

  it('filters sets and reps by exercise and links to progress and bodyweight', async () => {
    const storage = createMemoryStorage();
    await seed(storage, [session('a', 1, 80), session('b', 1, 70, squat)]);
    const navigation = nav();
    await wrap(<StatsHomeScreen navigation={navigation} route={{} as any} />, storage);
    await fireEvent.press(await screen.findByRole('button', { name: 'Week' }));
    expect(screen.getByLabelText(/^Sets per day.*max 6/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: `Filter: ${bench.name}` }));
    expect(screen.getByLabelText(/^Sets per day.*max 3/)).toBeTruthy();
    expect(screen.getByLabelText(/^Reps per day.*latest 0, max 15/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: `Progress: ${squat.name}` }));
    expect(navigation.navigate).toHaveBeenCalledWith('ExerciseProgress', { exerciseId: squat.id });
    await fireEvent.press(screen.getByRole('button', { name: 'Bodyweight' }));
    expect(navigation.navigate).toHaveBeenCalledWith('Bodyweight');
  });

  it('shows an empty state without finished workouts', async () => {
    await wrap(<StatsHomeScreen navigation={nav()} route={{} as any} />, createMemoryStorage());
    expect(await screen.findByText(/Finish a workout to see statistics/)).toBeTruthy();
  });

  it('renders three years of data quickly (NFR-10)', async () => {
    const storage = createMemoryStorage();
    const many = Array.from({ length: 600 }, (_, i) => session(`p${i}`, Math.floor(i * 1.8), 50 + (i % 40), i % 2 ? bench : squat));
    await seed(storage, many);
    const t0 = performance.now();
    await wrap(<StatsHomeScreen navigation={nav()} route={{} as any} />, storage);
    await fireEvent.press(await screen.findByRole('button', { name: 'All time' }));
    expect(screen.getByText('Workouts in this period: 600')).toBeTruthy();
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

describe('exercise progress', () => {
  const route = { params: { exerciseId: bench.id } } as any;

  it('shows progress and an estimate for 4 sessions over 14+ days', async () => {
    const storage = createMemoryStorage();
    await seed(storage, [session('a', 30, 80), session('b', 20, 85), session('c', 10, 90), session('d', 1, 95)]);
    await wrap(<ExerciseProgressScreen navigation={nav()} route={route} />, storage);
    expect(await screen.findByLabelText(/^Top set and estimated 1RM/)).toBeTruthy();
    expect(screen.getByLabelText(/^Prediction/)).toBeTruthy();
    expect(screen.getByText(/Estimate — based on your past results, not training or medical advice/)).toBeTruthy();
    expect(screen.getAllByText(/Projected in 4 \/ 8 \/ 12 weeks: .* kg/).length).toBe(2);
    expect(screen.getAllByText(/per week/).length).toBeGreaterThan(0);
  });

  it('shows projected values in lb', async () => {
    const storage = createMemoryStorage();
    await seed(storage, [session('a', 30, 80), session('b', 20, 85), session('c', 10, 90), session('d', 1, 95)], 'lb');
    await wrap(<ExerciseProgressScreen navigation={nav()} route={route} />, storage);
    expect((await screen.findAllByText(/Projected in 4 \/ 8 \/ 12 weeks: .* lb/)).length).toBe(2);
  });

  it('explains what is needed with only 3 sessions and draws no prediction', async () => {
    const storage = createMemoryStorage();
    await seed(storage, [session('a', 30, 80), session('b', 20, 85), session('c', 10, 90)]);
    await wrap(<ExerciseProgressScreen navigation={nav()} route={route} />, storage);
    expect(await screen.findByText(/at least 4 sessions over 14 days or more/)).toBeTruthy();
    expect(screen.queryByLabelText(/^Prediction/)).toBeNull();
    expect(screen.queryByText(/Projected in/)).toBeNull();
  });
});

describe('bodyweight', () => {
  it('adds a valid entry, rejects invalid input, lists and deletes', async () => {
    const storage = createMemoryStorage();
    await wrap(<BodyweightScreen navigation={nav()} route={{} as any} />, storage);
    const date = await screen.findByLabelText('Date (YYYY-MM-DD)');
    await fireEvent.changeText(date, '2026-13-01');
    await fireEvent.changeText(screen.getByLabelText('Weight (kg)'), '80');
    await fireEvent.press(screen.getByRole('button', { name: 'Save bodyweight' }));
    expect(screen.getByText(/Enter a valid date/)).toBeTruthy();
    await fireEvent.changeText(date, '2026-11-20');
    await fireEvent.changeText(screen.getByLabelText('Weight (kg)'), '5');
    await fireEvent.press(screen.getByRole('button', { name: 'Save bodyweight' }));
    expect(screen.getByText(/between 20 and 500 kg/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Weight (kg)'), '80,5');
    await fireEvent.press(screen.getByRole('button', { name: 'Save bodyweight' }));
    await fireEvent.changeText(date, '2026-11-21');
    await fireEvent.changeText(screen.getByLabelText('Weight (kg)'), '81');
    await fireEvent.press(screen.getByRole('button', { name: 'Save bodyweight' }));
    const repo = await Repository.load(storage);
    expect(repo.list('bodyweights').map((e) => [e.date, e.weightKg]).sort()).toEqual([['2026-11-20', 80.5], ['2026-11-21', 81]]);
    const rows = screen.getAllByText(/^2026-11-2\d: /);
    expect(rows.map((r) => r.props.children)).toEqual(['2026-11-21: 81 kg', '2026-11-20: 80.5 kg']);

    jest.spyOn(confirm, 'confirmAction').mockResolvedValue(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Delete bodyweight 2026-11-21' }));
    expect((await Repository.load(storage)).list('bodyweights').map((e) => e.date)).toEqual(['2026-11-20']);
    expect(screen.queryByText('2026-11-21: 81 kg')).toBeNull();
  });
});

describe('charts', () => {
  it('summarises the data and can show it as a table', async () => {
    const pts = [{ x: Date.UTC(2026, 0, 1), y: 2 }, { x: Date.UTC(2026, 0, 8), y: 5 }, { x: Date.UTC(2026, 0, 15), y: 3 }];
    await render(<LineChart title="Workouts per week" series={[{ id: 'w', label: 'Workouts', points: pts }]} formatX={(x) => new Date(x).toISOString().slice(0, 10)} />);
    expect(screen.getByLabelText('Workouts per week. Workouts: 3 points, latest 3, max 5')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Show as table: Workouts per week' }));
    expect(screen.getByText('2026-01-08')).toBeTruthy();
    expect(screen.getByText('Workouts: 5')).toBeTruthy();
  });
});
