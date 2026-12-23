/** Puts shows on the release tracker from elsewhere, such as the season chart. */
import { addBlock, everything, flyTo, seek, updateAnywhere, useBoard } from '../state/board.ts'
import { toast } from '../state/ui.ts'
import type { Pick, Show } from './releases.ts'

const WEEK = 7 * 86_400_000
/** What a tracker keeps of a show that's new on it. What came out before this week counts as seen. */
export const tracked = (s: Show, config: Record<string, any>) => ({
  shows: [...(config.shows ?? []), { id: s.id, title: s.title, cover: s.cover }],
  ...(s.last && { seen: { ...config.seen, [s.id]: s.last.at && Date.now() - s.last.at < WEEK ? s.last.episode - 1 : s.last.episode } }),
})
const find = () => { const isOne = (b: { type: string }) => b.type === 'releases'; return Object.values(useBoard.getState().blocks).find(isOne) ?? Object.values(everything()).find(isOne) }
const has = (config: Record<string, any>, id: number) => ((config.shows ?? []) as Pick[]).some(p => p.id === id)
/** Ids of the shows on the tracker that new ones go to. Joined, so it only changes when they do. */
export const useTracked = () => useBoard(() => ((find()?.config.shows ?? []) as Pick[]).map(p => p.id).join())
export function track(s: Show) {
  const b = find(), go = () => { const x = seek(x => x.type === 'releases'); if (x) flyTo(x) }
  if (!b) { if (addBlock('releases', tracked(s, {}))) toast(`“${s.title}” is on a new release tracker.`); return }
  if (has(b.config, s.id)) return go()
  updateAnywhere(b.id, tracked(s, b.config))
  toast(`“${s.title}” is on your release tracker.`, { label: 'Show', run: go })
}
export function untrack(id: number) {
  const b = find()
  if (!b) return
  const { [id]: _, ...seen } = b.config.seen ?? {}
  updateAnywhere(b.id, { shows: ((b.config.shows ?? []) as Pick[]).filter(p => p.id !== id), seen })
}
