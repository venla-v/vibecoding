import React from 'react';
import { Pressable, Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { DatabaseProvider, useDb, useDbMutation, useDbQuery } from '../src/db/DatabaseProvider';
import { createTestDatabase } from './testDb';

function ActiveProbe() {
  const active = useDbQuery((db) => db.workouts.getActive());
  const mutate = useDbMutation();
  const db = useDb();
  return (
    <>
      <Text testID="state">{active ? 'active' : 'none'}</Text>
      <Text testID="exercises">{String(db.exercises.list().length > 0)}</Text>
      <Pressable testID="start" onPress={() => mutate((d) => d.workouts.startEmpty())} />
    </>
  );
}

describe('DatabaseProvider', () => {
  it('supplies a working GymDatabase and refreshes queries after mutations', async () => {
    const db = createTestDatabase();
    await render(
      <DatabaseProvider database={db}>
        <ActiveProbe />
      </DatabaseProvider>,
    );
    expect(screen.getByTestId('state')).toHaveTextContent('none');
    expect(screen.getByTestId('exercises')).toHaveTextContent('true');
    await fireEvent.press(screen.getByTestId('start'));
    expect(screen.getByTestId('state')).toHaveTextContent('active');
    expect(db.workouts.getActive()).toBeDefined();
  });

  it('opens via the factory once and renders the error fallback on failure', async () => {
    const open = jest.fn(createTestDatabase);
    const { rerender } = await render(
      <DatabaseProvider open={open}>
        <ActiveProbe />
      </DatabaseProvider>,
    );
    await rerender(
      <DatabaseProvider open={open}>
        <ActiveProbe />
      </DatabaseProvider>,
    );
    expect(open).toHaveBeenCalledTimes(1);

    await render(
      <DatabaseProvider
        open={() => {
          throw new Error('boom');
        }}
        renderError={(e) => <Text>failed: {e.message}</Text>}
      >
        <ActiveProbe />
      </DatabaseProvider>,
    );
    expect(screen.getByText('failed: boom')).toBeTruthy();
  });

  it('notifies even when the mutation throws (transaction rolled back)', async () => {
    const db = createTestDatabase();
    let mutateRef: ReturnType<typeof useDbMutation> | undefined;
    function Grab() {
      mutateRef = useDbMutation();
      return null;
    }
    await render(
      <DatabaseProvider database={db}>
        <Grab />
      </DatabaseProvider>,
    );
    await act(() => {
      expect(() =>
        mutateRef!((d) => {
          d.workouts.startEmpty();
          throw new Error('fail');
        }),
      ).toThrow('fail');
    });
    expect(db.workouts.getActive()).toBeUndefined();
  });
});
