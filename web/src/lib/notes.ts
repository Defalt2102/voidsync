/** Reads the release notes out of CHANGELOG.md. */
export interface Release { version: string; items: string[] }

export const parseNotes = (md: string): Release[] => md.split(/^## /m).slice(1).map(part => {
  const [version, ...lines] = part.split('\n')
  return { version: version.trim(), items: lines.filter(l => l.startsWith('- ')).map(l => l.slice(2).trim()) }
})
export function newer(a: string, b: string): boolean {
  const x = a.split('.').map(Number), y = b.split('.').map(Number)
  const i = x.findIndex((n, k) => n !== y[k])
  return i >= 0 && x[i] > y[i]
}
/** Everything since the version someone last saw. Without one, only the latest. */
export const unseen = (all: Release[], current: string, seen: string | null) =>
  all.filter(r => !newer(r.version, current) && (seen ? newer(r.version, seen) : r.version === current))
