import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { BarChart, LineChart, dashArray, linePath, scale, timeDomain, valueDomain } from '../src/components/charts';
import { ThemeProvider } from '../src/theme/ThemeProvider';

const fmt = (v: number) => `${v.toFixed(0)} u`;
const fmtT = (t: number) => `d${t}`;

describe('chart scale helpers', () => {
  it('computes domains and scales', () => {
    expect(timeDomain([])).toBeNull();
    expect(valueDomain([{ t: 0, value: 5 }], true)).toEqual({ min: 0, max: 5 });
    const single = timeDomain([{ t: 1000, value: 1 }])!;
    expect(single.min).toBeLessThan(1000);
    expect(single.max).toBeGreaterThan(1000);
    const flat = valueDomain([{ t: 0, value: 10 }, { t: 1, value: 10 }])!;
    expect(flat.min).toBeLessThan(10);
    expect(flat.max).toBeGreaterThan(10);
    expect(scale(5, { min: 0, max: 10 }, 0, 100)).toBe(50);
    expect(scale(5, { min: 5, max: 5 }, 0, 100)).toBe(50);
    expect(linePath([{ x: 0, y: 1 }, { x: 2, y: 3 }])).toBe('M0.0 1.0 L2.0 3.0');
  });

  it('uses distinct dash patterns per line style (NFR-6)', () => {
    const styles = (['solid', 'dashed', 'dotted', 'dashdot'] as const).map(dashArray);
    expect(new Set(styles).size).toBe(4);
  });
});

describe('LineChart', () => {
  it('renders data with accessible summary and legend text', async () => {
    await render(
      <ThemeProvider>
        <LineChart
          testID="lc"
          series={[
            { id: 'a', label: 'Top set (solid line)', color: '#000', points: [{ t: 0, value: 10 }, { t: 10, value: 20 }] },
            { id: 'b', label: 'Estimate (dashed line)', color: '#00f', style: 'dashed', points: [{ t: 10, value: 20 }, { t: 20, value: 30 }] },
          ]}
          accessibilityLabel="Summary text"
          emptyText="Nothing"
          formatValue={fmt}
          formatTime={fmtT}
        />
      </ThemeProvider>,
    );
    expect(screen.getByLabelText('Summary text')).toBeTruthy();
    expect(screen.getByText('Top set (solid line)')).toBeTruthy();
    expect(screen.getByText('Estimate (dashed line)')).toBeTruthy();
    expect(screen.getByText('d0')).toBeTruthy();
    expect(screen.getByText('d20')).toBeTruthy();
    expect(screen.queryByTestId('lc-empty')).toBeNull();
  });

  it('shows the empty state without points', async () => {
    await render(
      <ThemeProvider>
        <LineChart testID="lc" series={[{ id: 'a', label: 'A', color: '#000', points: [] }]} accessibilityLabel="S" emptyText="Nothing yet" formatValue={fmt} formatTime={fmtT} />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('lc-empty')).toHaveTextContent('Nothing yet');
    expect(screen.getByLabelText('Nothing yet')).toBeTruthy();
  });
});

describe('BarChart', () => {
  it('renders bars with first/last labels', async () => {
    await render(
      <ThemeProvider>
        <BarChart testID="bc" bars={[{ t: 1, value: 2 }, { t: 2, value: 0 }, { t: 3, value: 5 }]} accessibilityLabel="Bars summary" emptyText="Empty" formatValue={fmt} formatTime={fmtT} />
      </ThemeProvider>,
    );
    expect(screen.getByLabelText('Bars summary')).toBeTruthy();
    expect(screen.getByText('d1')).toBeTruthy();
    expect(screen.getByText('d3')).toBeTruthy();
    expect(screen.getByText('5 u')).toBeTruthy();
  });

  it('shows the empty state when all bars are zero', async () => {
    await render(
      <ThemeProvider>
        <BarChart testID="bc" bars={[{ t: 1, value: 0 }]} accessibilityLabel="S" emptyText="No data" formatValue={fmt} formatTime={fmtT} />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('bc-empty')).toHaveTextContent('No data');
  });
});
