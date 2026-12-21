/** Reads the release notes out of CHANGELOG.md. How to write them is explained in CLAUDE.md. */
export interface Point { text: string; more: string[] }
/** A titled part of a release. `title` is null for points above the first title. */
export interface Part { title: string | null; points: Point[] }
export interface Release { version: string; parts: Part[] }

export const parseNotes = (md: string): Release[] => md.split(/^## /m).slice(1).map(section => {
  const [version, ...lines] = section.split('\n'), parts: Part[] = [{ title: null, points: [] }]
  for (const l of lines) {
    const part = parts.at(-1)!, title = l.match(/^### (.+)/)?.[1], point = l.match(/^- (.+)/)?.[1], more = l.match(/^\s+- (.+)/)?.[1]
    if (title) parts.push({ title: title.trim(), points: [] })
    else if (point) part.points.push({ text: point.trim(), more: [] })
    else if (more) part.points.at(-1)?.more.push(more.trim())
  }
  return { version: version.trim(), parts: parts.filter(p => p.points.length) }
})
export function newer(a: string, b: string): boolean {
  const x = a.split('.').map(Number), y = b.split('.').map(Number)
  const i = x.findIndex((n, k) => n !== y[k])
  return i >= 0 && x[i] > y[i]
}
/** Everything since the version someone last saw. Without one, only the latest. */
export const unseen = (all: Release[], current: string, seen: string | null) =>
  all.filter(r => !newer(r.version, current) && (seen ? newer(r.version, seen) : r.version === current))
