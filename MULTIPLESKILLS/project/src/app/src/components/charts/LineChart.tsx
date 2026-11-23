/**
 * LineChart: dependency-free SVG line chart (T-001: no chart library).
 *
 * Series are told apart by colour AND dash pattern AND marker shape, with a text legend (NFR-6).
 * `projection` series are always dashed. A "Show as table" toggle gives the same values as a table.
 */
import { useId, useState } from 'react';
import { t } from '../../i18n';
import './charts.css';

export interface Point {
  x: number;
  y: number;
}
export interface Series {
  name: string;
  points: Point[];
  /** Colour/marker index; defaults to the series index. Use the same style for a series and its projection. */
  style?: number;
  projection?: boolean;
}
export interface ChartProps {
  title: string;
  series: Series[];
  formatX(x: number): string;
  formatY(y: number): string;
}

export const W = 320;
export const H = 180;
export const M = { top: 10, right: 12, bottom: 26, left: 44 };
const DASH = ['', '6 3', '2 3', '10 3 2 3'];
const PROJECTION_DASH = '5 5';

/** About `count` round tick values covering [min, max]. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) [min, max] = min === 0 ? [0, 1] : [min - Math.abs(min) * 0.1, max + Math.abs(max) * 0.1];
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= Math.ceil(max / step) * step + step / 2; v += step) out.push(+v.toFixed(10));
  return out;
}

export function Marker({ shape, x, y }: { shape: number; x: number; y: number }) {
  switch (shape % 3) {
    case 0:
      return <circle cx={x} cy={y} r={3.5} />;
    case 1:
      return <rect x={x - 3.5} y={y - 3.5} width={7} height={7} />;
    default:
      return <path d={`M${x},${y - 4.5}L${x + 4.5},${y + 3.5}L${x - 4.5},${y + 3.5}Z`} />;
  }
}

const styleOf = (s: Series, i: number) => s.style ?? i;
const dashOf = (s: Series, i: number) => (s.projection ? PROJECTION_DASH : DASH[styleOf(s, i) % DASH.length]);

export function Legend({ series }: { series: Series[] }) {
  return (
    <ul className="chart-legend" aria-hidden="true">
      {series.map((s, i) => (
        <li key={s.name} className={`chart-s${styleOf(s, i) % 4}`}>
          <svg width="28" height="12" viewBox="0 0 28 12">
            <line x1="0" y1="6" x2="28" y2="6" strokeDasharray={dashOf(s, i)} />
            {!s.projection && <Marker shape={styleOf(s, i)} x={14} y={6} />}
          </svg>
          {s.name}
        </li>
      ))}
    </ul>
  );
}

/** Toggleable table with the chart's values: one row per point. */
export function DataTable({ title, series, formatX, formatY }: ChartProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="chart-table">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {open ? t('chart.hideTable') : t('chart.showTable')}
      </button>
      {open && (
        <table id={id}>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">{t('chart.series')}</th>
              <th scope="col">{t('chart.x')}</th>
              <th scope="col">{t('chart.value')}</th>
            </tr>
          </thead>
          <tbody>
            {series.flatMap((s) =>
              s.points.map((p, j) => (
                <tr key={`${s.name}-${j}`}>
                  <td>{s.name}</td>
                  <td>{formatX(p.x)}</td>
                  <td>{formatY(p.y)}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function summary({ title, series, formatY }: ChartProps): string {
  const parts = series
    .filter((s) => s.points.length)
    .map((s) => t('chart.summarySeries', { name: s.name, count: s.points.length, last: formatY(s.points[s.points.length - 1].y) }));
  return parts.length ? `${title}. ${parts.join('; ')}.` : `${title}. ${t('chart.noData')}`;
}

export default function LineChart(props: ChartProps) {
  const { title, series, formatX, formatY } = props;
  const all = series.flatMap((s) => s.points);
  if (!all.length)
    return (
      <figure className="chart">
        <figcaption>{title}</figcaption>
        <p className="chart-empty">{t('chart.noData')}</p>
      </figure>
    );

  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const p of all) [x0, x1, y0, y1] = [Math.min(x0, p.x), Math.max(x1, p.x), Math.min(y0, p.y), Math.max(y1, p.y)];
  const ticks = niceTicks(y0, y1);
  const [ty0, ty1] = [ticks[0], ticks[ticks.length - 1]];
  const pw = W - M.left - M.right;
  const ph = H - M.top - M.bottom;
  // A single x value is drawn in the middle.
  const sx = (x: number) => M.left + (x1 === x0 ? pw / 2 : ((x - x0) / (x1 - x0)) * pw);
  const sy = (y: number) => M.top + ph - ((y - ty0) / (ty1 - ty0 || 1)) * ph;
  const xTicks = x1 === x0 ? [x0] : [x0, (x0 + x1) / 2, x1];

  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary(props)} preserveAspectRatio="xMidYMid meet">
        <g className="chart-axis">
          {ticks.map((v) => (
            <g key={v}>
              <line x1={M.left} x2={W - M.right} y1={sy(v)} y2={sy(v)} className="chart-grid" />
              <text x={M.left - 4} y={sy(v)} dy="0.32em" textAnchor="end">
                {formatY(v)}
              </text>
            </g>
          ))}
          {xTicks.map((v, i) => (
            <text key={i} x={sx(v)} y={H - 8} textAnchor={xTicks.length === 1 ? 'middle' : (['start', 'middle', 'end'] as const)[i]}>
              {formatX(v)}
            </text>
          ))}
        </g>
        {series.map((s, i) => (
          <g key={s.name} className={`chart-s${styleOf(s, i) % 4}`} data-series={s.name}>
            <polyline points={s.points.map((p) => `${sx(p.x)},${sy(p.y)}`).join(' ')} strokeDasharray={dashOf(s, i)} />
            {!s.projection && s.points.map((p, j) => <Marker key={j} shape={styleOf(s, i)} x={sx(p.x)} y={sy(p.y)} />)}
          </g>
        ))}
      </svg>
      <Legend series={series} />
      <DataTable {...props} />
    </figure>
  );
}
