/** Drawing boards, countdowns and guessing games: which ones you're part of. The same for all of them (see server/joint.ts). */
import { renew } from '../lib/renew.ts'
import { create } from 'zustand'
import type { BlockType, Countdown, Drawing, Game, Joint, ServerEvent } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { addBlock, flyTo, seek } from './board.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

/** `heard` picks a new version, or the id of one that's gone, out of an event. Null if something changed in one that isn't here yet. */
export function store<T extends Joint>(path: string, block: BlockType, heard: (e: ServerEvent) => T | number | null | undefined) {
  const use = create<{ all: Record<number, T>; loaded: boolean }>(() => ({ all: {}, loaded: false }))
  const keep = (it: T) => { use.setState(s => ({ all: { ...s.all, [it.id]: it } })); return it.id }
  let loading = false, again = false
  async function reload() {
    if (loading) return void (again = true)
    loading = true
    try { do { again = false; const all = await get<T[]>(`/${path}`); if (!again) use.setState({ all: Object.fromEntries(all.map(x => [x.id, x])), loaded: true }) } while (again) } catch { /* the next event or reconnect tries again */ } finally { loading = false }
  }
  onLive(e => {
    if (e.t === 'social' && e.only) return
    if (e.t === 'social' && e.user) { if (loading) again = true; return use.setState(s => ({ all: renew(s.all, e.user!) })) }
    const it = heard(e)
    // An answer that is on its way may be older than this.
    if (loading && (it !== undefined || e.t === 'social')) again = true
    if (!use.getState().loaded) return
    if (e.t === 'social') void reload()
    if (typeof it === 'number') use.setState(s => { const { [it]: _, ...all } = s.all; return { all } }); else if (it) keep(it)
  })
  onReconnect(() => { if (use.getState().loaded) void reload() })
  useSession.subscribe((s, p) => { if (!s.me && p.me) use.setState({ all: {}, loaded: false }) })
  return {
    use,
    load: reload,
    /** Loads once something on screen needs them. */
    need: () => { if (!use.getState().loaded && !loading) void reload() },
    create: async (name: string) => keep(await api<T>('POST', `/${path}`, { name })), join: async (code: string) => keep(await api<T>('POST', `/${path}/join`, { code })),
    /** The new version arrives as an event. */
    call: async (method: string, rest: string, body?: unknown) => { try { await api(method, `/${path}/${rest}`, body); return true } catch (e) { toast(errorText(e)); return false } },
    /** Goes to the block showing this one, or adds one. */
    open: (id: number) => { const b = seek(b => b.type === block && b.config.id === id); if (b) flyTo(b); else addBlock(block, { id }) },
  }
}
export const drawings = store<Drawing>('drawings', 'draw', e => (e.t === 'drawing' ? e.drawing : e.t === 'drawing-gone' ? e.id : undefined))
export const countdowns = store<Countdown>('countdowns', 'countdown', e => (e.t === 'countdown' ? e.countdown : e.t === 'countdown-gone' ? e.id : undefined))
export const games = store<Game>('games', 'guess', e => (e.t === 'game' ? e.game : e.t === 'game-gone' ? e.id : undefined))
