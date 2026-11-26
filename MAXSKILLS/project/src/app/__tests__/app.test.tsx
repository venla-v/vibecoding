import { fireEvent, render, screen } from '@testing-library/react-native';
import App from '../src/App';
import { Repository } from '../src/data/repository';
import { createMemoryStorage } from '../src/data/storage';

describe('App', () => {
  it('renders all five tabs with text labels', async () => {
    await render(<App storage={createMemoryStorage()} />);
    for (const label of ['Workout', 'Templates', 'History', 'Stats', 'Settings']) {
      expect(await screen.findByRole('button', { name: new RegExp(label) })).toBeTruthy();
    }
  });

  it('toggles the weight unit in Settings and persists it (FR-33)', async () => {
    const storage = createMemoryStorage();
    await render(<App storage={storage} />);
    await fireEvent.press(await screen.findByRole('button', { name: /Settings/ }));
    const lb = await screen.findByRole('button', { name: 'Pounds (lb)' });
    expect(screen.getByRole('button', { name: 'Kilograms (kg)' })).toBeSelected();
    await fireEvent.press(lb);
    expect(await screen.findByRole('button', { name: 'Pounds (lb)', selected: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Kilograms (kg)' })).not.toBeSelected();
    expect((await Repository.load(storage)).getSettings().unit).toBe('lb');
  });
});
