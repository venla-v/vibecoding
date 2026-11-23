/**
 * ExercisePicker — full-screen modal to choose an exercise from the library (FR-1) or add a custom one (FR-2).
 *
 * Props (keep stable, reused by the workout screen):
 *   onPick(exercise: Exercise): void   called for each chosen (or newly created) exercise
 *   onClose(): void                    close request (Close button, Escape); also called right after a pick unless `multiple`
 *   multiple?: boolean                 keep the picker open after a pick so several exercises can be added
 *
 * Search by name and filter by muscle group; results grouped by muscle group, sorted by name.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { Equipment, Exercise, MuscleGroup } from '../domain';
import { useExercises } from '../data/hooks';
import { addCustomExercise } from '../data/repo';
import { t } from '../i18n';
import { errorMessage } from '../i18n/errors';
import './components.css';

export const MUSCLE_GROUPS: MuscleGroup[] = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs', 'glutes', 'core'];
export const EQUIPMENT: Equipment[] = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'other'];

export interface ExercisePickerProps {
  onPick(exercise: Exercise): void;
  onClose(): void;
  multiple?: boolean;
}

export default function ExercisePicker({ onPick, onClose, multiple }: ExercisePickerProps) {
  const id = useId();
  const [search, setSearch] = useState('');
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup | ''>('');
  const [status, setStatus] = useState('');
  const [showForm, setShowForm] = useState(false);
  const exercises = useExercises({ search, muscleGroup: muscleGroup || undefined });
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    searchRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  const pick = (x: Exercise) => {
    onPick(x);
    if (multiple) setStatus(t('picker.added', { name: x.name }));
    else onClose();
  };

  return (
    <div className="modal-backdrop">
      <div
        className="modal picker"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
        }}
      >
        <div className="picker-header">
          <h2 id={`${id}-title`}>{t('picker.title')}</h2>
          <button type="button" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
        <div className="picker-filters">
          <label>
            {t('picker.search')}
            <input ref={searchRef} type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <label>
            {t('picker.filterMuscle')}
            <select value={muscleGroup} onChange={(e) => setMuscleGroup(e.target.value as MuscleGroup | '')}>
              <option value="">{t('muscle.all')}</option>
              {MUSCLE_GROUPS.map((m) => (
                <option key={m} value={m}>
                  {t(`muscle.${m}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p role="status" className="visually-hidden">
          {status}
        </p>
        <div className="picker-list">
          {exercises === undefined ? (
            <p>{t('common.loading')}</p>
          ) : exercises.length === 0 ? (
            <p>{t('picker.empty')}</p>
          ) : (
            MUSCLE_GROUPS.filter((m) => exercises.some((x) => x.muscleGroup === m)).map((m) => (
              <section key={m} aria-labelledby={`${id}-${m}`}>
                <h3 id={`${id}-${m}`}>{t(`muscle.${m}`)}</h3>
                <ul>
                  {exercises
                    .filter((x) => x.muscleGroup === m)
                    .map((x) => (
                      <li key={x.id}>
                        <button type="button" onClick={() => pick(x)}>
                          <span>{x.name}</span>
                          {x.custom && <small>{t('picker.custom')}</small>}
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            ))
          )}
        </div>
        {showForm ? (
          <CustomExerciseForm defaultMuscle={muscleGroup || 'chest'} defaultName={search} onCreated={pick} />
        ) : (
          <button type="button" onClick={() => setShowForm(true)}>
            + {t('picker.newExercise')}
          </button>
        )}
      </div>
    </div>
  );
}

function CustomExerciseForm(props: { defaultMuscle: MuscleGroup; defaultName: string; onCreated(x: Exercise): void }) {
  const id = useId();
  const [name, setName] = useState(props.defaultName);
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup>(props.defaultMuscle);
  const [equipment, setEquipment] = useState<Equipment>('barbell');
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      props.onCreated(await addCustomExercise({ name, muscleGroup, equipment }));
      setName('');
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <form className="picker-form" onSubmit={submit} aria-labelledby={`${id}-title`} noValidate>
      <h3 id={`${id}-title`}>{t('picker.newExercise')}</h3>
      <label>
        {t('picker.name')}
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : undefined}
          autoFocus
        />
      </label>
      {error && (
        <p id={`${id}-err`} role="alert" className="field-error">
          {error}
        </p>
      )}
      <label>
        {t('picker.muscleGroup')}
        <select value={muscleGroup} onChange={(e) => setMuscleGroup(e.target.value as MuscleGroup)}>
          {MUSCLE_GROUPS.map((m) => (
            <option key={m} value={m}>
              {t(`muscle.${m}`)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('picker.equipment')}
        <select value={equipment} onChange={(e) => setEquipment(e.target.value as Equipment)}>
          {EQUIPMENT.map((q) => (
            <option key={q} value={q}>
              {t(`equipment.${q}`)}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="primary">
        {t('picker.create')}
      </button>
    </form>
  );
}
