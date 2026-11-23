import 'fake-indexeddb/auto';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { resetDb } from './db';
import { useTemplates } from './hooks';
import { saveTemplate } from './repo';

beforeEach(resetDb);

it('live hooks update when data changes', async () => {
  const { result } = renderHook(() => useTemplates());
  await waitFor(() => expect(result.current).toEqual([]));
  await saveTemplate({ name: 'Push', exercises: [] });
  await waitFor(() => expect(result.current?.map((t) => t.name)).toEqual(['Push']));
});
