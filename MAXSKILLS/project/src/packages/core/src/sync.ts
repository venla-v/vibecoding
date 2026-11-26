import type { BaseRecord } from './models';

/** Union by id; newer updatedAt wins, ties go to the larger JSON. Tombstones are ordinary records. */
export function mergeRecords<T extends BaseRecord>(local: T[], remote: T[]): { merged: T[]; conflicts: Array<{ id: string; kept: T; discarded: T }> } {
  const byId = new Map<string, T>(), conflicts: Array<{ id: string; kept: T; discarded: T }> = [];
  for (const r of [...local, ...remote]) {
    const cur = byId.get(r.id);
    if (!cur) { byId.set(r.id, r); continue; }
    const a = JSON.stringify(cur), b = JSON.stringify(r);
    if (a === b) continue;
    const rWins = r.updatedAt !== cur.updatedAt ? r.updatedAt > cur.updatedAt : b > a;
    conflicts.push({ id: r.id, kept: rWins ? r : cur, discarded: rWins ? cur : r });
    if (rWins) byId.set(r.id, r);
  }
  const byKey = (x: { id: string }, y: { id: string }) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
  return { merged: [...byId.values()].sort(byKey), conflicts: conflicts.sort(byKey) };
}
