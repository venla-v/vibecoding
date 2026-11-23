/** Pure scaling helpers shared by the SVG charts (kept separate so they are unit-testable). */

export interface ChartPoint {
  t: number;
  value: number;
}

export interface Domain {
  min: number;
  max: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Domain of x values; a single point is widened by ±1 day so it is drawn in the middle. */
export function timeDomain(points: readonly ChartPoint[]): Domain | null {
  if (points.length === 0) return null;
  let min = Infinity;
  let max = -Infinity;
  for (const p of points) {
    if (p.t < min) min = p.t;
    if (p.t > max) max = p.t;
  }
  return min === max ? { min: min - DAY_MS, max: max + DAY_MS } : { min, max };
}

/**
 * Domain of y values with 5% padding. With `includeZero` the domain starts at 0 (bar charts).
 * Flat data is widened by ±1 (or ±10%) so the line is drawn in the middle.
 */
export function valueDomain(points: readonly ChartPoint[], includeZero = false): Domain | null {
  if (points.length === 0) return null;
  let min = Infinity;
  let max = -Infinity;
  for (const p of points) {
    if (p.value < min) min = p.value;
    if (p.value > max) max = p.value;
  }
  if (includeZero) {
    min = Math.min(0, min);
    return { min, max: max <= min ? min + 1 : max };
  }
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    return { min: min - pad, max: max + pad };
  }
  const pad = (max - min) * 0.05;
  return { min: Math.max(0, min - pad), max: max + pad };
}

/** Linear map of `v` from `domain` onto [r0, r1]. */
export function scale(v: number, domain: Domain, r0: number, r1: number): number {
  const span = domain.max - domain.min;
  if (span === 0) return (r0 + r1) / 2;
  return r0 + ((v - domain.min) / span) * (r1 - r0);
}

/** SVG path "M x y L x y …" for a polyline. */
export function linePath(points: readonly { x: number; y: number }[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
}
