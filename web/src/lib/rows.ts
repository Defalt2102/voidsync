/** The list of blocks in Application mode while something in it is dragged. Only arithmetic, so it's easy to test. The dragging is in components/app/Blocks.tsx. */

/** A block, or a group with the blocks `in` it. */
export interface Row { id: string; in?: string[] }
/** Something in the list one can point at: a block, the name of a group, or the thin end of one. */
export interface Spot { id: string; kind: 'block' | 'head' | 'tail'; /** The group a block is in. */ group?: string; top: number; h: number }
export type Target = { before: string } | { after: string } | { into: string; at: number } | { hold: string }
/** The group that's being made. It isn't on the board before it's dropped. */
export const FRESH = 'fresh'

/** What it means to be at `y`. Null for "stay where you are". */
export function aim(spots: Spot[], y: number, drag: { id: string; group: boolean }): Target | null {
  const mine = (s: Spot) => s.id === drag.id || (drag.group && s.group === drag.id)
  // A group moves past others as a whole.
  const list = drag.group ? whole(spots) : spots
  if (!list.length) return null
  const last = list[list.length - 1], first = list[0]
  if (y >= last.top + last.h) return mine(last) ? null : { after: last.group && last.kind === 'block' && !drag.group ? last.group : last.id }
  const s = y < first.top ? first : list.find(s => y >= s.top && y < s.top + s.h)
  if (!s || mine(s)) return null
  const at = Math.max(0, (y - s.top) / s.h)
  if (drag.group) return at < .5 ? { before: s.id } : { after: s.id }
  if (s.kind === 'tail') return { after: s.id }
  if (s.kind === 'head') return at < .35 ? { before: s.id } : { into: s.id, at: 0 }
  // Blocks in the middle of each other for a while become a group. Those in one already only change places.
  if (!s.group && at >= .28 && at <= .72) return { hold: s.id }
  return at < .5 ? { before: s.id } : { after: s.id }
}
function whole(spots: Spot[]): Spot[] {
  const out: Spot[] = []
  for (const s of spots) { const of = s.kind === 'block' ? s.group : s.id, last = out[out.length - 1]; if (of && last?.id === of) last.h = s.top + s.h - last.top; else out.push({ id: of ?? s.id, kind: 'block', top: s.top, h: s.h }) }
  return out
}

export const parentOf = (rows: Row[], id: string) => rows.find(r => r.in?.includes(id))?.id
/** Without a block or group. One that was only just being made falls apart again. */
export const without = (rows: Row[], id: string): Row[] => rows.filter(r => r.id !== id).flatMap(r => { const left = r.in?.filter(x => x !== id); return !left ? [r] : left.length === r.in!.length ? [r] : r.id === FRESH ? left.map(x => ({ id: x })) : [{ ...r, in: left }] })

/** The list with it at its new place. */
export function put(rows: Row[], id: string, t: Target): Row[] {
  const row = rows.find(r => r.id === id) ?? { id }, rest = without(rows, id), solid = !!row.in
  if ('hold' in t) return rest.map(r => (r.id === t.hold && !r.in ? { id: FRESH, in: [t.hold, id] } : r))
  if ('into' in t) return rest.map(r => (r.id === t.into && r.in && !solid ? { ...r, in: [...r.in.slice(0, t.at), id, ...r.in.slice(t.at)] } : r))
  const mark = 'before' in t ? t.before : t.after, more = 'before' in t ? 0 : 1, i = rest.findIndex(r => r.id === mark)
  if (i >= 0) return [...rest.slice(0, i + more), row, ...rest.slice(i + more)]
  const g = rest.findIndex(r => r.in?.includes(mark))
  if (g < 0) return rows
  if (solid) return [...rest.slice(0, g + more), row, ...rest.slice(g + more)]
  const at = rest[g].in!.indexOf(mark) + more
  return rest.map((r, n) => (n === g ? { ...r, in: [...r.in!.slice(0, at), id, ...r.in!.slice(at)] } : r))
}
export const same = (a: Row[], b: Row[]) => JSON.stringify(a) === JSON.stringify(b)
