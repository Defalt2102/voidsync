/** What trace.moe says about a frame of an anime. Kept apart from the window (SourceFinder.tsx), so it can be tested. */
export interface Scene { id: number; title: string; episode: string; at: number; sure: number; image: string }
export function scenesOf(j: any): Scene[] {
  const seen = new Set<number>()
  return (Array.isArray(j?.result) ? j.result : []).flatMap((r: any): Scene[] => {
    const a = r.anilist
    if (!a?.id || a.isAdult || seen.has(a.id) || r.similarity < 0.8) return []
    seen.add(a.id)
    return [{ id: a.id, title: a.title?.english || a.title?.romaji || a.title?.native || 'Unknown', episode: r.episode ? String(r.episode) : '', at: Math.round(r.from ?? 0), sure: Math.round(r.similarity * 100), image: String(r.image ?? '') }]
  }).slice(0, 3)
}
