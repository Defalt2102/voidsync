/** Reads the release notes out of CHANGELOG.md. How to write them is explained in docs/releasing.md. */
export interface Point { text: string; more: string[] }
/** A titled part of a release. `title` is null for points above the first title. */
export interface Part { title: string | null; points: Point[] }
/** One edition: what's new since the one before. `version` is the newest in it. */
export interface Release { version: string; date: string | null; /** A few words each, for the popup that asks to reload. */ tags: string[]; parts: Part[] }

export const parseNotes = (md: string): Release[] => md.split(/^## (?=\d)/m).slice(1).map(section => {
  const [head, ...lines] = section.split(/^## /m)[0].split('\n'), [, version, date] = head.match(/^(\S+)(?: \((.+)\))?/)!, parts: Part[] = [{ title: null, points: [] }]
  for (const l of lines) {
    const part = parts.at(-1)!, title = l.match(/^### (.+)/)?.[1], point = l.match(/^- (.+)/)?.[1], more = l.match(/^\s+- (.+)/)?.[1]
    if (title) parts.push({ title: title.trim(), points: [] })
    else if (point) part.points.push({ text: point.trim(), more: [] })
    else if (more) part.points.at(-1)?.more.push(more.trim())
  }
  return { version, date: date ?? null, tags: section.match(/^<!-- tags: (.+) -->$/m)?.[1].split(',').map(t => t.trim()) ?? [], parts: parts.filter(p => p.points.length) }
})
/** Small changes. They stand at the end of an edition, folded, without demos. */
export const isSmall = (p: Part) => p.title === 'Bugfixes'
/** What it's about, in a few words each: the bold starts of its points. */
export const gists = (r: Release) => r.parts.filter(p => !isSmall(p)).flatMap(p => p.points.flatMap(x => x.text.match(/^\*\*(.+?)[.:,]?\*\*/)?.[1] ?? []))
/** What fits on a tag. Editions without any of their own show their topics. */
export const tagsOf = (r: Release) => (r.tags.length ? r.tags : r.parts.flatMap(p => (isSmall(p) ? [] : p.title ?? [])))
/** The edition a version is part of. */
export const editionOf = (all: Release[], version: string) => all.findLast(r => !newer(version, r.version))
export function newer(a: string, b: string): boolean {
  const x = a.split('.').map(Number), y = b.split('.').map(Number)
  const i = x.findIndex((n, k) => n !== y[k])
  return i >= 0 && x[i] > y[i]
}
/** Everything since the version someone last saw. Without one, only the latest. */
export const unseen = (all: Release[], current: string, seen: string | null) =>
  all.filter(r => !newer(r.version, current) && (seen ? newer(r.version, seen) : r.version === current))
