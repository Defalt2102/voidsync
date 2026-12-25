/**
 * One block in a small window of its own (`/?widget=<id>`), which the Windows program keeps on top. The board knows which
 * ones are out and leaves their place empty, so nothing plays twice. All windows of a browser talk through one channel.
 */
import { create } from 'zustand'
import type { Block } from '../../../shared/types.ts'

/** The block this window shows, if it's such a window. */
export const WIDGET = new URLSearchParams(location.search).get('widget')
type Said = { who: true } | { out: string } | { back: string } | { home: string } | { go: string }
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('voidsync-widgets') : null
const say = (m: Said) => channel?.postMessage(m)

export const useWidgets = create<{ out: string[] }>(() => ({ out: [] }))
const set = (id: string, on: boolean) => useWidgets.setState(s => (s.out.includes(id) === on ? s : { out: on ? [...s.out, id] : s.out.filter(x => x !== id) }))
/** Set by lib/go.ts. */
export const asked = { go: (_to: string) => {} }
/** Something a small window has no place for, such as a chat, opens on the board. */
export const onBoard = (to: string) => say({ go: to })

/** Closes this window. What a page says while it's closing often gets lost, so it says so first. */
export function leave() { if (WIDGET) say({ back: WIDGET }); setTimeout(() => window.close(), 60) }

let heard = new Set<string>()
if (channel) channel.onmessage = ({ data: m }: MessageEvent<Said>) => {
  if (WIDGET) {
    if ('who' in m) say({ out: WIDGET })
    if ('home' in m && m.home === WIDGET) leave()
    return
  }
  if ('out' in m) { heard.add(m.out); set(m.out, true) }
  if ('back' in m) set(m.back, false)
  if ('go' in m) asked.go(m.go)
}
if (WIDGET) { say({ out: WIDGET }); for (const type of ['beforeunload', 'pagehide']) addEventListener(type, () => say({ back: WIDGET! })) } else {
  say({ who: true })
  // One that ended without a word.
  setInterval(() => {
    if (!useWidgets.getState().out.length) return
    heard = new Set(); say({ who: true })
    setTimeout(() => { for (const id of useWidgets.getState().out) if (!heard.has(id)) set(id, false) }, 1500)
  }, 5000)
}
/** Older versions of the Windows program can't. */
export const canPopOut = () => !!channel && (!('voidsyncProgram' in window) || 'voidsyncDesk' in window)
/** `at` is a place on the screen. Without a way back to this page, as it would share what's playing in this tab. */
export function popOut(b: Block, at?: { x: number; y: number }) {
  const w = Math.min(b.w, screen.availWidth - 40), h = Math.min(b.h, screen.availHeight - 60)
  window.open(`/?widget=${encodeURIComponent(b.id)}`, '_blank', `popup,noopener,width=${w},height=${h}${at ? `,left=${Math.round(at.x)},top=${Math.round(at.y)}` : ''}`)
}
export const bringBack = (id: string) => { say({ home: id }); set(id, false) }
