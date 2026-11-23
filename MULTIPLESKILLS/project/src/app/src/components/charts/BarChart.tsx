/** BarChart: one-series SVG bar chart for counts per bucket; same table alternative as LineChart. */
import { t } from '../../i18n';
import { DataTable, H, M, W, niceTicks, summary } from './LineChart';
import './charts.css';

export interface BarChartProps {
  title: string;
  /** Series name used in the summary and table. */
  name: string;
  bars: { label: string; value: number }[];
  formatY?(y: number): string;
}

export default function BarChart({ title, name, bars, formatY = String }: BarChartProps) {
  // Table/summary reuse the line-chart helpers with x = bar index.
  const series = [{ name, points: bars.map((b, i) => ({ x: i, y: b.value })) }];
  const common = { title, series, formatX: (i: number) => bars[i].label, formatY };
  if (!bars.length)
    return (
      <figure className="chart">
        <figcaption>{title}</figcaption>
        <p className="chart-empty">{t('chart.noData')}</p>
      </figure>
    );

  const ticks = niceTicks(0, Math.max(1, ...bars.map((b) => b.value)));
  const top = ticks[ticks.length - 1];
  const pw = W - M.left - M.right;
  const ph = H - M.top - M.bottom;
  const slot = pw / bars.length;
  const sy = (y: number) => M.top + ph - (y / top) * ph;
  const labelEvery = Math.ceil(bars.length / 7);

  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary(common)}>
        <g className="chart-axis">
          {ticks.map((v) => (
            <g key={v}>
              <line x1={M.left} x2={W - M.right} y1={sy(v)} y2={sy(v)} className="chart-grid" />
              <text x={M.left - 4} y={sy(v)} dy="0.32em" textAnchor="end">
                {formatY(v)}
              </text>
            </g>
          ))}
          {bars.map((b, i) =>
            i % labelEvery === 0 ? (
              <text key={i} x={M.left + slot * (i + 0.5)} y={H - 8} textAnchor="middle">
                {b.label}
              </text>
            ) : null,
          )}
        </g>
        <g className="chart-bars">
          {bars.map((b, i) => (
            <rect key={i} x={M.left + slot * i + slot * 0.15} width={slot * 0.7} y={sy(b.value)} height={Math.max(0, sy(0) - sy(b.value))} />
          ))}
        </g>
      </svg>
      <DataTable {...common} />
    </figure>
  );
}
