/** Two people changed the same text at once: puts both changes into it. Used for notes on shared boards, by the server and the browsers. */
interface Splice { at: number; end: number; put: string }

/** What turns `a` into `b`, by lines, and within a line only where it differs. */
export function splices(a: string, b: string): Splice[] {
  if (a === b) return []
  const x = a.split(/(?<=\n)/), y = b.split(/(?<=\n)/)
  let from = 0, back = 0
  while (from < x.length && from < y.length && x[from] === y[from]) from++
  while (back < x.length - from && back < y.length - from && x[x.length - 1 - back] === y[y.length - 1 - back]) back++
  const n = x.length - from - back, m = y.length - from - back, w = m + 1, out: Splice[] = []
  // Longest common lines. Texts that differ all over count as one change.
  const len = n * m <= 400_000 ? new Uint16Array((n + 1) * w) : null
  if (len) for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) len[i * w + j] = x[from + i] === y[from + j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1])
  let at = x.slice(0, from).join('').length, i = 0, j = 0
  while (i < n || j < m) {
    if (len && i < n && j < m && x[from + i] === y[from + j]) { at += x[from + i].length; i++; j++; continue }
    let old = '', put = ''
    while ((i < n || j < m) && !(len && i < n && j < m && x[from + i] === y[from + j])) {
      if (j >= m || (len && i < n && len[(i + 1) * w + j] >= len[i * w + j + 1])) old += x[from + i++]; else put += y[from + j++]
    }
    let p = 0, q = 0
    while (p < old.length && p < put.length && old[p] === put[p]) p++
    while (q < old.length - p && q < put.length - p && old[old.length - 1 - q] === put[put.length - 1 - q]) q++
    out.push({ at: at + p, end: at + old.length - q, put: put.slice(p, put.length - q) })
    at += old.length
  }
  return out
}
/** `mine` and `theirs` both came from `base`. Nothing anyone wrote is lost, what one of them deleted is gone. */
export function merge(base: string, mine: string, theirs: string): string {
  if (mine === base || mine === theirs) return theirs
  if (theirs === base) return mine
  const a = splices(base, theirs), same = (s: Splice) => a.some(t => t.at === s.at && t.end === s.end && t.put === s.put), below = (s: Splice) => Number(s.put.startsWith('\n'))
  // In the same spot, what's added to the line comes before new lines below it.
  const all = [...a, ...splices(base, mine).filter(s => !same(s))].sort((s, t) => s.at - t.at || below(s) - below(t))
  let out = '', pos = 0
  for (const s of all) {
    if (s.at > pos) { out += base.slice(pos, s.at); pos = s.at }
    out += s.put
    pos = Math.max(pos, s.end)
  }
  return out + base.slice(pos)
}
/** One more line at the end. Whoever is writing there goes on where they are, so an empty line stays the last one. The same line isn't added twice in a row. */
export const withLine = (text: string, line: string) => (text.trimEnd().split('\n').at(-1) === line ? text : !text || text.endsWith('\n') ? `${text}${line}\n` : `${text}\n${line}`)
