/** The one WebSocket. Reconnects by itself and re-announces what this tab watches. */
import { useCompanion } from './companion.ts'
import type { About, ClientEvent, Page, ServerEvent } from '../../../shared/types.ts'

type Handler = (e: ServerEvent) => void
const handlers = new Set<Handler>()
const reconnects = new Set<() => void>()
const feeds = new Map<string, Set<(p: Page<any>) => void>>()
let onStatus = (_online: boolean) => {}
export const whenStatus = (fn: typeof onStatus) => { onStatus = fn }
let ws: WebSocket | null = null
let wanted = false
let tries = 0
let opened = false
let timer = 0
let announce = 0

const send = (e: ClientEvent) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(e)) }
export const sendLive = send
let rooms: number[] = [], casting: { room: number; peer: string } | undefined
/** Tells who's in which watchroom. Said again on every new connection. */
export function announceRooms(ids: number[], cast?: { room: number; peer: string }) { rooms = ids; casting = cast; send({ t: 'rooms', ids, ...(cast && { cast }) }) }

let here = false
/** Tells whether someone is looking at this tab. While they aren't, the server sends notifications. */
export function announceHere(on: boolean) { if (on !== here) { here = on; send({ t: 'here', on }) } }

declare global { interface Window { /** The Windows program or Rift. Older ones only say that they're there. */ voidsyncProgram?: true | { name: 'desktop' | 'rift'; version: string } } }
/** Tells what this page runs with, which admins see in VoidMonitor. */
function announceAbout() {
  const p = window.voidsyncProgram, about: About = { version: __VERSION__, companion: useCompanion.getState().version, program: !p ? null : p === true ? { name: null, version: null } : { name: p.name, version: p.version } }
  send({ t: 'about', about })
}
useCompanion.subscribe((s, p) => { if (s.version !== p.version) announceAbout() })

let seeing: string[] = []
/** Tells what shared things are in view. */
export function announceSeeing(what: string[]) { seeing = what; send({ t: 'seeing', what }) }

function watchChanged() {
  clearTimeout(announce)
  announce = window.setTimeout(() => send({ t: 'watch', feeds: [...feeds.keys()] }), 50)
}

function open() {
  if (!wanted || ws) return
  const socket = (ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`))
  socket.onopen = () => {
    tries = 0
    onStatus(true)
    watchChanged()
    send({ t: 'page', build: __BUILD__ })
    announceAbout()
    if (here) send({ t: 'here', on: true })
    if (rooms.length) announceRooms(rooms, casting)
    if (seeing.length) announceSeeing(seeing)
    // Anything may have changed while we were away.
    if (opened) reconnects.forEach(fn => fn())
    opened = true
  }
  socket.onmessage = m => {
    const e = JSON.parse(m.data) as ServerEvent
    if (e.t === 'feed') feeds.get(e.feed)?.forEach(fn => fn(e.page))
    else handlers.forEach(fn => fn(e))
  }
  socket.onclose = () => {
    if (ws !== socket) return
    ws = null
    if (tries > 1) onStatus(false)
    clearTimeout(timer)
    timer = window.setTimeout(open, Math.min(15_000, 400 * 2 ** tries++) * (0.7 + Math.random() * 0.6))
  }
}
window.addEventListener('online', () => { clearTimeout(timer); open() })

export function connect() { wanted = true; open() }
export function disconnect() {
  wanted = false; opened = false; tries = 0
  onStatus(true)
  clearTimeout(timer)
  const s = ws
  ws = null
  s?.close()
}
export function onLive(fn: Handler) { handlers.add(fn); return () => { handlers.delete(fn) } }
export function onReconnect(fn: () => void) { reconnects.add(fn); return () => { reconnects.delete(fn) } }
export function watchServerFeed(feed: string, fn: (p: Page<any>) => void) {
  const set = feeds.get(feed) ?? new Set()
  feeds.set(feed, set.add(fn))
  watchChanged()
  return () => {
    set.delete(fn)
    if (!set.size && feeds.get(feed) === set) feeds.delete(feed)
    watchChanged()
  }
}
