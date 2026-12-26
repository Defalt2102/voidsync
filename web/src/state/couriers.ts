/**
 * Sending to a chat straight from the right-click menu of the companion, since version 1.12: hands it a key that can do only that (server/couriers.ts),
 * and tells it the latest chats. The Windows program needs no key, as it's signed in itself.
 */
import { create } from 'zustand'
import type { Courier } from '../../../shared/types.ts'
import { api } from '../lib/api.ts'
import { tellCourier, useCompanion } from '../lib/companion.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { browser } from '../lib/pack.ts'
import { useSession } from './session.ts'
import { called, useSocial, writable } from './social.ts'

export const canCarry = (version: string | null) => { const [a, b] = (version ?? '0.0').split('.').map(Number); return a > 1 || (a === 1 && b >= 12) }
export const useCouriers = create<{ list: Courier[] | null }>(() => ({ list: null }))
export const loadCouriers = async () => useCouriers.setState({ list: await api<Courier[]>('GET', '/couriers') })

/** The same four, in the same order, as `/carry` gives. */
function latest() {
  const { conversations, friends } = useSocial.getState(), me = useSession.getState().me!.id
  return conversations.filter(c => writable(c, me, friends)).sort((a, b) => (b.last?.id ?? 0) - (a.last?.id ?? 0) || b.id - a.id).slice(0, 4)
    .map(c => { const other = c.type === 'dm' && c.members.find(m => m.id !== me); return { id: c.id, name: (other ? called(other) : c.name) ?? 'Chat' } })
}
const system = () => (/Windows/.test(navigator.userAgent) ? 'Windows' : /Mac/.test(navigator.userAgent) ? 'Mac' : /Linux|X11/.test(navigator.userAgent) ? 'Linux' : '')
const nameHere = () => [browser() ?? 'Browser', system()].filter(Boolean).join(' on ')

let told = '', busy = false
async function tell(again = false) {
  const me = useSession.getState().me
  if (busy || !me || me.mustChange || !useSocial.getState().loaded || !canCarry(useCompanion.getState().version)) return
  const chats = latest(), now = JSON.stringify([me.id, chats])
  if (now === told && !again) return
  busy = true
  try {
    if (!(await tellCourier({ user: me.id, chats })) && !('voidsyncProgram' in window)) {
      const { key } = await api<{ key: string | null }>('POST', '/couriers', { name: nameHere(), again })
      if (key) await tellCourier({ user: me.id, chats, key })
    }
    told = now
  } catch { /* the next change tries again */ } finally { busy = false }
  if (JSON.stringify([me.id, latest()]) !== now) soon()
}
let timer = 0
const soon = () => { clearTimeout(timer); timer = window.setTimeout(() => void tell(), 600) }
export const connectHere = () => tell(true)
export async function disconnect(c: Courier) {
  await api('DELETE', `/couriers/${c.id}`)
}

useSocial.subscribe((s, p) => { if (s.conversations !== p.conversations || s.friends !== p.friends || s.notes !== p.notes || s.loaded !== p.loaded) soon() })
useCompanion.subscribe((s, p) => { if (s.version !== p.version || s.starts !== p.starts || s.keyless !== p.keyless) { told = ''; soon() } })
useSession.subscribe((s, p) => {
  if (s.me?.id === p.me?.id) return
  told = ''; useCouriers.setState({ list: null })
  // Signed out, its key is worth nothing anymore.
  if (!s.me && canCarry(useCompanion.getState().version)) void tellCourier({ user: 0, chats: [] }).catch(() => {})
  else soon()
})
/** After a change elsewhere: if this browser was disconnected, its companion forgets the key. */
async function check() {
  await loadCouriers()
  const here = useCouriers.getState().list!.find(c => c.here)
  if (here && !here.on && canCarry(useCompanion.getState().version)) await tellCourier({ user: 0, chats: [] })
}
onLive(e => { if (e.t === 'couriers') void check().catch(() => {}) })
onReconnect(() => { if (useCouriers.getState().list) void loadCouriers().catch(() => {}) })
