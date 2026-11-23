import 'fake-indexeddb/auto';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('App shell', () => {
  it('renders the five tabs and the workout screen by default', () => {
    render(<MemoryRouter><App /></MemoryRouter>);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    for (const name of ['Workout', 'Templates', 'History', 'Stats', 'Settings']) {
      expect(nav).toHaveTextContent(name);
    }
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Workout');
  });

  it('navigates to a tab screen', async () => {
    render(<MemoryRouter><App /></MemoryRouter>);
    await userEvent.click(screen.getByRole('link', { name: /Stats/ }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Stats');
    expect(screen.getByRole('link', { name: /Stats/ })).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the tab active on a sub-path', () => {
    render(<MemoryRouter initialEntries={['/history/abc']}><App /></MemoryRouter>);
    expect(screen.getByRole('link', { name: /History/ })).toHaveAttribute('aria-current', 'page');
  });
});
