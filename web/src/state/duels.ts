/** Art duels: the lobbies you're in, and how their games go. */
import type { Art, Duel } from '../../../shared/types.ts'
import { api, errorText } from '../lib/api.ts'
import { heardNow } from '../lib/clock.ts'
import { store } from './joints.ts'
import { onlyRated } from './library.ts'
import { toast } from './ui.ts'

export const duels = store<Duel>('duels', 'duel', (e): Duel | number | null | undefined => {
  if (e.t === 'duel') { heardNow(e.duel.now); return e.duel }
  if (e.t === 'duel-gone') return e.id
  if (e.t !== 'duel-now') return undefined
  heardNow(e.now.now)
  const d = duels.use.getState().all[e.id], s = e.scores
  if (!d) return null
  return { ...d, ...e.now, ...(e.taste && { taste: e.taste }), ...(s && { pics: d.pics.map(p => (s[p.id] ? { ...p, score: s[p.id][0], wins: s[p.id][1], seen: s[p.id][2] } : p)) }) }
})
/** Puts artworks into a lobby. Ratings nobody knows yet are looked up first if only SFW may go in. */
export async function putIn(d: Duel, arts: Art[]) {
  const had = new Set(d.pics.map(p => p.id)), fresh = arts.filter(a => !had.has(a.key))
  if (!fresh.length) return void toast(arts.length ? 'All of these are in already.' : 'There’s nothing in this folder.')
  let added = 0, refused = 0, full = false
  try {
    const list = d.rules.sfw ? await onlyRated(fresh) : fresh
    refused = fresh.length - list.length
    for (let i = 0; i < list.length && !full; i += 40) { const r = await api<{ added: number; refused: number; full: boolean }>('POST', `/duels/${d.id}/pics`, { arts: list.slice(i, i + 40) }); added += r.added; refused += r.refused; full = r.full }
    toast(`${added === 1 ? '1 picture' : `${added} pictures`} added.${refused ? ` ${refused} left out, as only SFW ones may go in.` : ''}${full ? ' The lobby is full now.' : ''}`)
  } catch (e) { toast(errorText(e)) }
}
