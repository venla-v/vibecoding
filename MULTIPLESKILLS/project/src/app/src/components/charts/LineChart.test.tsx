import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import BarChart from './BarChart';
import LineChart, { niceTicks } from './LineChart';

const fmt = { formatX: (x: number) => `d${x}`, formatY: (y: number) => `${y}kg` };

it('renders nothing-to-show text for 0 points', () => {
  render(<LineChart title="Empty" series={[{ name: 'A', points: [] }]} {...fmt} />);
  expect(screen.getByText('No data for this period.')).toBeInTheDocument();
});

it('renders a single point with a summary label', () => {
  render(<LineChart title="One" series={[{ name: 'A', points: [{ x: 5, y: 10 }] }]} {...fmt} />);
  const img = screen.getByRole('img');
  expect(img).toHaveAttribute('aria-label', 'One. A: 1 points, latest 10kg.');
  expect(img.querySelectorAll('[data-series="A"] circle')).toHaveLength(1);
});

it('distinguishes series by dash pattern and marker, and lists them in a legend', () => {
  const { container } = render(
    <LineChart
      title="Two"
      series={[
        { name: 'A', points: [{ x: 1, y: 1 }, { x: 2, y: 2 }] },
        { name: 'B', points: [{ x: 1, y: 3 }, { x: 2, y: 4 }] },
        { name: 'B proj', points: [{ x: 2, y: 4 }, { x: 3, y: 5 }], style: 1, projection: true },
      ]}
      {...fmt}
    />,
  );
  const dash = (n: string) => container.querySelector(`[data-series="${n}"] polyline`)!.getAttribute('stroke-dasharray');
  expect(new Set([dash('A'), dash('B'), dash('B proj')]).size).toBe(3);
  expect(container.querySelectorAll('[data-series="B"] rect')).toHaveLength(2);
  expect(container.querySelector('.chart-legend')).toHaveTextContent('AB');
});

it('shows the values as a table on demand', async () => {
  render(<LineChart title="T" series={[{ name: 'A', points: [{ x: 1, y: 42 }, { x: 2, y: 43 }] }]} {...fmt} />);
  await userEvent.click(screen.getByRole('button', { name: 'Show as table' }));
  const table = screen.getByRole('table', { name: 'T' });
  expect(within(table).getAllByRole('row')).toHaveLength(3);
  expect(table).toHaveTextContent('d142kg');
  expect(screen.getByRole('button', { name: 'Hide table' })).toHaveAttribute('aria-expanded', 'true');
});

it('bar chart handles no bars and lists values in its table', async () => {
  const { unmount } = render(<BarChart title="B" name="Workouts" bars={[]} />);
  expect(screen.getByText('No data for this period.')).toBeInTheDocument();
  unmount();
  render(<BarChart title="B" name="Workouts" bars={[{ label: 'Mon', value: 2 }, { label: 'Tue', value: 0 }]} />);
  await userEvent.click(screen.getByRole('button', { name: 'Show as table' }));
  expect(screen.getByRole('table')).toHaveTextContent('WorkoutsMon2');
});

it('niceTicks covers the range with round steps', () => {
  expect(niceTicks(0, 10)).toEqual([0, 2.5, 5, 7.5, 10]);
  expect(niceTicks(5, 5).length).toBeGreaterThan(1);
});
