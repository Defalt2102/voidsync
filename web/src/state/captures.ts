/** Note Delivery: what's waiting, the key that opens the dark screen, and sending something off. */
import { create } from 'zustand'
import type { Block, Capture } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { calm } from '../lib/calm.ts'
import { comboOf } from '../lib/capture/keys.ts'
import { MAX_CAPTURE, write } from '../lib/capture/scene.ts'
import '../lib/capture/scene.css'
import { onLive, onReconnect } from '../lib/live.ts'
import { addBlock, everything, flyTo, useBoard } from './board.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

export const useCaptures = create<{ list: Capture[]; loaded: boolean; /** Came in while the black hole was still on its way. */ held: Capture[] | null }>(() => ({ list: [], loaded: false, held: null }))
const load = async () => { try { useCaptures.setState({ list: await get<Capture[]>('/captures'), loaded: true }) } catch { /* the next change tries again */ } }
export const needCaptures = () => { if (!useCaptures.getState().loaded) void load() }
const put = (list: Capture[], c: Capture) => (list.some(x => x.id === c.id) ? list.map(x => (x.id === c.id ? c : x)) : [c, ...list].sort((a, b) => b.at - a.at || b.id - a.id))
const release = () => useCaptures.setState(s => ({ list: (s.held ?? []).reduce(put, s.list), held: null }))

export const DEFAULT_KEY = 'Alt+N'
/** Empty when it's turned off. */
export const keyOf = (b: Pick<Block, 'config'>) => (typeof b.config.key === 'string' ? b.config.key : DEFAULT_KEY)
const deliveries = () => Object.values(everything()).filter(b => b.type === 'delivery')

/** The dark screen. What's written lands in the block, or says where it went if that isn't in view. */
export function capture() {
  const seen = () => {
    for (const el of document.querySelectorAll<HTMLElement>('.block-delivery .deliveries')) {
      const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + Math.min(46, r.height / 2)
      if (r.width && x > 0 && x < innerWidth && y > 0 && y < innerHeight) return { x, y }
    }
    return null
  }
  let there = false
  write({
    calm: calm(), target: () => { const at = seen(); there = !!at; return at },
    send: async text => { useCaptures.setState(s => ({ held: s.held ?? [] })); try { await api('POST', '/captures', { text }) } catch (e) { release(); throw new Error(errorText(e)) } },
    landed: () => {
      release()
      const here = Object.values(useBoard.getState().blocks).find(b => b.type === 'delivery')
      if (!there && !seen()) toast('It’s in Note Delivery.', here && { label: 'Show', run: () => flyTo(here) })
    },
    closed: release,
  })
}
export async function changeCapture(c: Capture, text: string) { await api('PUT', `/captures/${c.id}`, { text }) }
/** Takes it out. `said` is what happened to it. */
export function takeCapture(c: Capture, said: string) {
  useCaptures.setState(s => ({ list: s.list.filter(x => x.id !== c.id) }))
  api('DELETE', `/captures/${c.id}`).then(
    () => toast(said, { label: 'Undo', run: () => void api('POST', '/captures', { text: c.text, at: c.at }).catch(e => toast(errorText(e))) }),
    e => { useCaptures.setState(s => ({ list: put(s.list, c) })); toast(errorText(e)) })
}

/* ---------- Dragging one away ---------- */

export const CAPTURE = 'application/x-voidsync-capture'
let carried: Capture | null = null
export function carry(e: React.DragEvent, c: Capture) {
  e.stopPropagation()
  carried = c
  e.dataTransfer.setData(CAPTURE, String(c.id)); e.dataTransfer.setData('text/plain', c.text)
  e.dataTransfer.effectAllowed = 'copyMove'
}
/** Dropped somewhere that took the text, such as a chat, a note or another program. */
export function carriedOff(e: React.DragEvent) {
  const c = carried
  carried = null
  if (c && e.dataTransfer.dropEffect !== 'none') takeCapture(c, 'Delivered.')
}
/** Becomes a note on the board. */
export function unpack(c: Capture | null = carried, at?: { x: number; y: number }) {
  carried = null
  if (c && addBlock('note', { text: c.text }, at)) takeCapture(c, 'It’s a note on your board now.')
}

/* ---------- The key ---------- */

addEventListener('keydown', e => {
  if (e.repeat || !(e.ctrlKey || e.altKey || e.metaKey || /^F\d/.test(e.key)) || !useSession.getState().me || (e.target as Element | null)?.closest?.('.key-chip.asking')) return
  const combo = comboOf(e)
  if (!combo || !deliveries().some(b => keyOf(b) === combo)) return
  e.preventDefault(); e.stopPropagation()
  capture()
}, true)
/** The Windows program listens for the same keys everywhere, and shows the same dark screen in the same colour. */
declare global { interface Window { voidsyncDesk?: (know: { notes: string[]; hue: string; calm: boolean }) => void } }
let known = ''
function tellProgram() {
  if (!window.voidsyncDesk || !useBoard.getState().loaded) return
  const know = { notes: [...new Set(deliveries().map(keyOf).filter(Boolean))], hue: getComputedStyle(document.documentElement).getPropertyValue('--hue').trim(), calm: calm() }, now = JSON.stringify(know)
  if (now !== known) { known = now; window.voidsyncDesk(know) }
}
useBoard.subscribe((s, p) => { if (s.blocks !== p.blocks || s.loaded !== p.loaded) tellProgram() })
useSession.subscribe(() => setTimeout(tellProgram, 100))
addEventListener('voidsync-write', () => { if (useSession.getState().me) capture() })
onLive(e => {
  if (e.t === 'capture') useCaptures.setState(s => (s.held && !s.list.some(c => c.id === e.capture.id) ? { held: [...s.held, e.capture] } : { list: put(s.list, e.capture) }))
  if (e.t === 'capture-gone') useCaptures.setState(s => ({ list: s.list.filter(c => c.id !== e.id) }))
})
onReconnect(() => { if (useCaptures.getState().loaded) void load() })
useSession.subscribe((s, p) => { if (!s.me && p.me) useCaptures.setState({ list: [], loaded: false, held: null }) })
export { MAX_CAPTURE }
