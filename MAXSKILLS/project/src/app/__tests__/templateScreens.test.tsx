import { createTemplate, startWorkout, finishWorkout, BUILT_IN_EXERCISES, type WorkoutTemplate } from '@workout/core';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { AppDataProvider } from '../src/data/AppDataContext';
import { Repository } from '../src/data/repository';
import { createMemoryStorage } from '../src/data/storage';
import * as confirm from '../src/components/confirmAction';
import ExerciseLibraryScreen from '../src/screens/templates/ExerciseLibraryScreen';
import TemplateEditScreen from '../src/screens/templates/TemplateEditScreen';
import TemplateListScreen from '../src/screens/templates/TemplateListScreen';
import ExercisePickerScreen from '../src/screens/workout/ExercisePickerScreen';

const bench = BUILT_IN_EXERCISES.find((e) => e.name === 'Bench Press')!;
const squat = BUILT_IN_EXERCISES.find((e) => e.name === 'Squat')!;

function nav() {
  const parentNavigate = jest.fn();
  return { navigate: jest.fn(), goBack: jest.fn(), getParent: () => ({ navigate: parentNavigate }), parentNavigate } as any;
}
const wrap = (el: React.ReactElement, storage = createMemoryStorage()) => render(<AppDataProvider storage={storage}>{el}</AppDataProvider>);
async function seed(storage: ReturnType<typeof createMemoryStorage>, fn: (r: Repository) => Promise<void>) { await fn(await Repository.load(storage)); }
const reload = (s: ReturnType<typeof createMemoryStorage>) => Repository.load(s);
const yes = () => jest.spyOn(confirm, 'confirmAction').mockResolvedValue(true);

afterEach(() => jest.restoreAllMocks());

describe('template list', () => {
  it('creates a template and navigates to edit; duplicates; deletes without touching sessions (TR-10)', async () => {
    const storage = createMemoryStorage();
    const session = finishWorkout(startWorkout({ exercises: [bench], history: [] }));
    await seed(storage, (r) => r.upsertMany('sessions', [session]));
    const navigation = nav();
    await wrap(<TemplateListScreen navigation={navigation} route={{} as any} />, storage);
    expect(await screen.findByText(/No templates yet/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'New template' }));
    await fireEvent.changeText(screen.getByLabelText('Template name'), 'Push');
    await fireEvent.press(screen.getByRole('button', { name: 'Create' }));
    const tpl = (await reload(storage)).list('templates')[0];
    expect(tpl.name).toBe('Push');
    expect(navigation.navigate).toHaveBeenCalledWith('TemplateEdit', { templateId: tpl.id });

    await fireEvent.press(await screen.findByRole('button', { name: 'Duplicate Push' }));
    expect((await reload(storage)).list('templates').map((x) => x.name).sort()).toEqual(['Push', 'Push (copy)']);

    yes();
    await fireEvent.press(screen.getByRole('button', { name: 'Delete Push' }));
    const after = await reload(storage);
    expect(after.list('templates').map((x) => x.name)).toEqual(['Push (copy)']);
    expect(after.list('sessions')).toEqual([session]);
  });

  it('start workout creates exactly one active session pre-filled from history', async () => {
    const storage = createMemoryStorage();
    const t = { ...createTemplate('Push', [bench.id]) };
    const past = finishWorkout(startWorkout({ template: t, exercises: [bench], history: [] }));
    past.exercises[0].sets = [{ id: 's1', reps: 5, weightKg: 80, completed: true }];
    await seed(storage, async (r) => { await r.upsertMany('templates', [t]); await r.upsertMany('sessions', [past]); });
    const navigation = nav();
    await wrap(<TemplateListScreen navigation={navigation} route={{} as any} />, storage);
    await fireEvent.press(await screen.findByRole('button', { name: 'Start workout Push' }));
    const sessions = (await reload(storage)).list('sessions').filter((s) => s.status === 'active');
    expect(sessions).toHaveLength(1);
    expect(sessions[0].templateId).toBe(t.id);
    expect(sessions[0].exercises[0].sets[0]).toMatchObject({ reps: 5, weightKg: 80 });
    expect(navigation.parentNavigate).toHaveBeenCalledWith('WorkoutTab', { screen: 'ActiveWorkout' });
    // second start: confirm -> go to active, no second session
    const spy = yes();
    await fireEvent.press(screen.getByRole('button', { name: 'Start workout Push' }));
    expect(spy).toHaveBeenCalled();
    expect((await reload(storage)).list('sessions').filter((s) => s.status === 'active')).toHaveLength(1);
  });
});

describe('template edit', () => {
  it('keeps typed text while typing a decimal weight key by key', async () => {
    const storage = createMemoryStorage();
    const t = { ...createTemplate('Legs'), exercises: [{ exerciseId: squat.id }] } as WorkoutTemplate;
    await seed(storage, (r) => r.upsertMany('templates', [t]));
    await wrap(<TemplateEditScreen navigation={nav()} route={{ params: { templateId: t.id } } as any} />, storage);
    const input = await screen.findByLabelText('Weight (kg) for Squat');
    await fireEvent.changeText(input, '1');
    await fireEvent.changeText(screen.getByLabelText('Weight (kg) for Squat'), '10');
    await fireEvent.changeText(screen.getByLabelText('Weight (kg) for Squat'), '102');
    await fireEvent.changeText(screen.getByLabelText('Weight (kg) for Squat'), '102.');
    expect(screen.getByLabelText('Weight (kg) for Squat').props.value).toBe('102.');
    await fireEvent.changeText(screen.getByLabelText('Weight (kg) for Squat'), '102.5');
    expect(screen.getByLabelText('Weight (kg) for Squat').props.value).toBe('102.5');
    expect((await reload(storage)).get('templates', t.id)!.exercises[0].targetWeightKg).toBe(102.5);
  });

  it('offers a way back when the template no longer exists', async () => {
    const navigation = nav();
    await wrap(<TemplateEditScreen navigation={navigation} route={{ params: { templateId: 'gone' } } as any} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Back to templates' }));
    expect(navigation.navigate).toHaveBeenCalledWith('TemplateList');
  });

  it('adds via picker, reorders, sets plan and persists', async () => {
    const storage = createMemoryStorage();
    const t = createTemplate('Push');
    await seed(storage, (r) => r.upsertMany('templates', [t]));
    const navigation = nav();
    const edit = await wrap(<TemplateEditScreen navigation={navigation} route={{ params: { templateId: t.id } } as any} />, storage);
    await fireEvent.press(await screen.findByRole('button', { name: 'Add exercise' }));
    expect(navigation.navigate).toHaveBeenCalledWith('ExercisePicker', { mode: 'template', templateId: t.id });
    await edit.unmount();
    // picker adds two exercises
    for (const name of ['Bench Press', 'Squat']) {
      const nv = nav();
      const p = await wrap(<ExercisePickerScreen navigation={nv} route={{ params: { mode: 'template', templateId: t.id } } as any} />, storage);
      await fireEvent.press(await screen.findByRole('button', { name: new RegExp(`^${name}`) }));
      expect(nv.goBack).toHaveBeenCalled();
      await p.unmount();
    }
    await wrap(<TemplateEditScreen navigation={navigation} route={{ params: { templateId: t.id } } as any} />, storage);
    await fireEvent.press(await screen.findByRole('button', { name: 'Move up Squat' }));
    expect((await reload(storage)).get('templates', t.id)!.exercises.map((e) => e.exerciseId)).toEqual([squat.id, bench.id]);
    await fireEvent.changeText(screen.getByLabelText('Sets for Squat'), '4');
    await fireEvent.changeText(screen.getByLabelText('Reps for Squat'), '6');
    await fireEvent.changeText(screen.getByLabelText('Weight (kg) for Squat'), '100');
    expect((await reload(storage)).get('templates', t.id)!.exercises[0]).toMatchObject({ exerciseId: squat.id, plannedSets: 4, targetReps: 6, targetWeightKg: 100 });
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Bench Press' }));
    expect((await reload(storage)).get('templates', t.id)!.exercises).toHaveLength(1);
  });
});

describe('exercise library', () => {
  it('searches, filters, creates custom with validation and deletes custom', async () => {
    const storage = createMemoryStorage();
    await wrap(<ExerciseLibraryScreen navigation={nav()} route={{} as any} />, storage);
    await screen.findByText(/Bench Press/);
    await fireEvent.changeText(screen.getByLabelText('Search exercises'), 'squat');
    expect(screen.queryByText(/Bench Press/)).toBeNull();
    expect(screen.getByText(/^Squat/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Search exercises'), '');
    await fireEvent.press(screen.getByRole('button', { name: 'Chest' }));
    expect(screen.queryByText(/^Squat/)).toBeNull();
    expect(screen.getByText(/Bench Press/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Add custom exercise' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save exercise' }));
    expect(await screen.findByText('Enter a name.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Name'), 'bench press');
    await fireEvent.press(screen.getByRole('button', { name: 'Save exercise' }));
    expect(await screen.findByText('An exercise with this name already exists.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Cable Fly');
    await fireEvent.press(screen.getByRole('button', { name: 'Save exercise' }));
    const created = (await reload(storage)).list('exercises').find((e) => e.name === 'Cable Fly')!;
    expect(created.builtIn).toBe(false);
    expect(screen.queryByRole('button', { name: 'Delete Bench Press' })).toBeNull();
    yes();
    await fireEvent.press(await screen.findByRole('button', { name: 'Delete Cable Fly' }));
    expect((await reload(storage)).list('exercises').find((e) => e.name === 'Cable Fly')).toBeUndefined();
  });
});

describe('exercise picker (workout mode)', () => {
  it('adds to the active session and offers inline create', async () => {
    const storage = createMemoryStorage();
    const active = startWorkout({ exercises: [], history: [] });
    await seed(storage, (r) => r.upsertMany('sessions', [active]));
    const nv = nav();
    await wrap(<ExercisePickerScreen navigation={nv} route={{ params: { mode: 'workout' } } as any} />, storage);
    await fireEvent.press(await screen.findByRole('button', { name: /^Bench Press/ }));
    expect((await reload(storage)).activeSession()!.exercises.map((e) => e.exerciseId)).toEqual([bench.id]);
    expect(nv.goBack).toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Search exercises'), 'Zottman Curl');
    await fireEvent.press(await screen.findByRole('button', { name: 'Create "Zottman Curl"' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save exercise' }));
    const s = (await reload(storage)).activeSession()!;
    expect(s.exercises.map((e) => e.exerciseName)).toEqual(['Bench Press', 'Zottman Curl']);
  });
});
