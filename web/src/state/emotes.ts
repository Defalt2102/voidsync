/** Emotes everyone here can use. They come live from the Discord servers of this VoidSync's bot. */
import { create } from 'zustand'
import { emotePattern, written, type Emote, type EmoteServer } from '../../../shared/emotes.ts'
import { get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'

/** `code` is what people type between colons. The same name in two servers gets a number. */
export interface Coded extends Emote { code: string; token: string }
interface State { servers: { id: string; name: string; emotes: Coded[] }[]; byCode: Map<string, Coded>; byToken: Map<string, Coded> }
export const useEmotes = create<State>(() => ({ servers: [], byCode: new Map(), byToken: new Map() }))
function set(list: EmoteServer[]) {
  const byCode = new Map<string, Coded>(), byToken = new Map<string, Coded>()
  const servers = list.map(s => ({ ...s, emotes: s.emotes.map(e => {
    let code = e.name
    for (let n = 2; byCode.has(code); n++) code = `${e.name}~${n}`
    const c = { ...e, code, token: written(e) }
    byCode.set(code, c); byToken.set(c.token, c)
    return c
  }) }))
  useEmotes.setState({ servers, byCode, byToken })
}
export async function loadEmotes() { set(await get<EmoteServer[]>('/emotes')) }
/** From the message box to the message, and what the box shows for a picked emoji. */
export const encode = (text: string) => text.replace(/:(\w{2,32}(?:~\d+)?):/g, (all, code) => useEmotes.getState().byCode.get(code)?.token ?? all)
export const typed = (picked: string) => { const e = useEmotes.getState().byToken.get(picked); return e ? `:${e.code}: ` : picked }
export const onlyEmotes = (body: string) => emotePattern().test(body) && !body.replace(emotePattern(), '').trim()
export function findEmotes(q: string, most: number): Coded[] {
  const all = [...useEmotes.getState().byCode.values()], words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const rank = (e: Coded) => (e.code.toLowerCase().startsWith(words[0]) ? 0 : 1)
  return words.length ? all.filter(e => words.every(w => e.code.toLowerCase().includes(w))).sort((a, b) => rank(a) - rank(b)).slice(0, most) : []
}
onLive(e => { if (e.t === 'emotes') set(e.servers) })
onReconnect(() => void loadEmotes().catch(() => {}))
