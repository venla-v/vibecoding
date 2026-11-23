import { fireEvent, render, screen } from '@testing-library/react-native';
import { BarChart, LineChart, downsample, niceTicks, strideIndices } from '..';

const fmt = (v: number) => String(Math.round(v * 10) / 10);
const fmtX = (x: number) => `d${x}`;

describe('chart maths', () => {
  it('nice ticks cover the domain', () => {
    const ticks = niceTicks(3, 97, 4);
    expect(ticks[0]).toBeLessThanOrEqual(3);
    expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(97);
    expect(niceTicks(5, 5).length).toBeGreaterThan(1);
  });

  it('downsamples long series keeping first and last', () => {
    const pts = Array.from({ length: 2000 }, (_, i) => ({ x: i, y: Math.sin(i / 50) }));
    const d = downsample(pts, 100);
    expect(d).toHaveLength(100);
    expect(d[0]).toEqual(pts[0]);
    expect(d[99]).toEqual(pts[1999]);
    expect(downsample(pts.slice(0, 10), 100)).toHaveLength(10);
  });

  it('stride indices include first and last', () => {
    expect(strideIndices(5, 10)).toEqual([0, 1, 2, 3, 4]);
    const s = strideIndices(100, 6);
    expect(s[0]).toBe(0);
    expect(s[s.length - 1]).toBe(99);
    expect(s.length).toBeLessThanOrEqual(6);
  });
});

describe('LineChart', () => {
  const series = [
    { id: 'a', label: 'Top set', marker: 'circle' as const, points: [{ x: 1, y: 50 }, { x: 2, y: 55 }, { x: 3, y: 60 }] },
    { id: 'b', label: 'Projected', dashed: true, marker: 'triangle' as const, points: [{ x: 3, y: 60 }, { x: 4, y: 62 }] },
  ];

  it('has an accessible summary, legend and table toggle', async () => {
    await render(
      <LineChart title="Progress" series={series} formatX={fmtX} formatY={fmt} unit="kg" estimateFromX={3} estimateLabel="Estimate" testID="lc" />,
    );
    const img = screen.getByTestId('lc-image');
    expect(img.props.accessibilityRole).toBe('image');
    expect(img.props.accessibilityLabel).toContain('Progress.');
    expect(img.props.accessibilityLabel).toContain('Top set: 3 points, from 50 (d1) to 60 (d3).');
    expect(img.props.accessibilityLabel).toContain('Values after d3 are estimates.');
    expect(screen.getByLabelText('Projected, dashed line, triangles')).toBeTruthy();
    expect(screen.getByLabelText('Top set, solid line, circles')).toBeTruthy();

    expect(screen.queryByTestId('lc-table')).toBeNull();
    await fireEvent.press(screen.getByTestId('lc-table-toggle'));
    expect(screen.getByTestId('lc-table')).toBeTruthy();
    expect(screen.getByLabelText('d2: 55')).toBeTruthy();
    expect(screen.getByLabelText('d4: 62')).toBeTruthy();
    expect(screen.getByText('Hide table')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('lc-table-toggle'));
    expect(screen.queryByTestId('lc-table')).toBeNull();
  });

  it('renders an empty state', async () => {
    await render(<LineChart title="Empty" series={[]} formatX={fmtX} formatY={fmt} testID="lc" />);
    expect(screen.getByTestId('lc-image').props.accessibilityLabel).toBe('Empty. No data.');
  });

  it('renders a long series quickly (downsampled)', async () => {
    const pts = Array.from({ length: 1500 }, (_, i) => ({ x: i, y: i % 37 }));
    const t0 = Date.now();
    await render(<LineChart title="Long" series={[{ id: 'l', label: 'L', points: pts }]} formatX={fmtX} formatY={fmt} testID="lc" />);
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(screen.getByTestId('lc-image').props.accessibilityLabel).toContain('1500 points');
  });
});

describe('BarChart', () => {
  it('summarises bars and lists them in the table', async () => {
    const data = [
      { label: 'Mon', value: 1 },
      { label: 'Tue', value: 0 },
      { label: 'Wed', value: 2 },
    ];
    await render(<BarChart title="Workouts" seriesLabel="Workouts" data={data} formatY={fmt} testID="bc" />);
    expect(screen.getByTestId('bc-image').props.accessibilityLabel).toBe('Workouts. 3 periods. Total 3, highest 2 (Wed).');
    await fireEvent.press(screen.getByTestId('bc-table-toggle'));
    expect(screen.getByLabelText('Tue: 0')).toBeTruthy();
  });
});
