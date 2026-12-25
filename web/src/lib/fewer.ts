/** Someone who scrolled far and came back doesn't need the whole list. What's further down is fetched again when they go there. */
export const FEW = 80
/** Keeps at least `needed` entries, up to the end of a page, so loading more goes on right there. */
export function fewer<S extends { items: unknown[]; next: number | null; ends: { key: string; next: number }[] }>(s: S, keyOf: (t: any) => string, needed: number): S {
  const least = Math.max(FEW, needed)
  if (s.items.length <= least + 40) return s
  const at = new Map(s.items.map((t, i) => [keyOf(t), i])), n = s.ends.findIndex(e => (at.get(e.key) ?? -1) + 1 >= least)
  if (n < 0) return s
  const long = at.get(s.ends[n].key)! + 1
  return long === s.items.length ? s : { ...s, items: s.items.slice(0, long), next: s.ends[n].next, ends: s.ends.slice(0, n + 1) }
}
