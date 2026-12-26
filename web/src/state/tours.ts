/** Tours of shared boards. The guide's page says what it shows, those who follow glide along. Moving the canvas yourself lets go of the guide. */
import { create } from 'zustand'
import type { Tour, View } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect, sendLive } from '../lib/live.ts'
import { inApp } from './app.ts'
import { camera, isStacked, onCamera, onSteer, setCamera, switchBoard, useBoard, viewRect } from './board.ts'
import { deskId, desks, keyOf } from './desks.ts'
import { focusOn, leaveFocus } from './groups.ts'
import { useSession } from './session.ts'
import { called, sendMessage, useSocial } from './social.ts'
import { toast } from './ui.ts'

const PLACE = 'voidsync-tour'
/** This tab leads that tour, also after a reload. */
const mine = () => { try { return Number(sessionStorage.getItem(PLACE)) || 0 } catch { return 0 } }
const setMine = (desk: number) => { try { if (desk) sessionStorage.setItem(PLACE, String(desk)); else sessionStorage.removeItem(PLACE) } catch { /* private mode */ } useTours.setState(s => ({ all: { ...s.all } })) }
export const useTours = create<{ all: Record<number, Tour>; loaded: boolean; following: number | null }>(() => ({ all: {}, loaded: false, following: null }))
const me = () => useSession.getState().me?.id
/** The tour this tab leads. */
export const leadIn = (all: Record<number, Tour>) => { const t = all[mine()]; return t && t.by === me() ? t : undefined }

let asked = false
export function needTours() { if (!asked) { asked = true; void load() } }
async function load() {
  try {
    const all = Object.fromEntries((await get<Tour[]>('/tours')).map(t => [t.desk, t])), { following } = useTours.getState()
    useTours.setState({ all, loaded: true })
    if (following && !all[following]?.followers.includes(me()!)) over()
  } catch { asked = false }
}
onReconnect(() => { if (asked) void load() })
useSession.subscribe((s, p) => { if (s.me?.id !== p.me?.id) { asked = false; useTours.setState({ all: {}, loaded: false, following: null }); if (s.me && mine()) needTours() } })

/** Invites a chat along, and goes to the board. */
export async function startTour(chat: number, desk: number) {
  await sendMessage(chat, '', { tour: desk })
  setMine(desk)
  if (useTours.getState().following) await unfollow()
  switchBoard(keyOf(desk))
  say(true)
}
export const stopTour = (desk: number) => { setMine(0); return api('DELETE', `/desks/${desk}/tour`).catch(e => toast(errorText(e))) }

let last = 0, timer = 0
function say(now = false) {
  const t = leadIn(useTours.getState().all), { board, focus } = useBoard.getState()
  if (!t || deskId(board) !== t.desk || isStacked()) return
  clearTimeout(timer)
  const wait = now ? 0 : 50 - (Date.now() - last)
  if (wait > 0) { timer = window.setTimeout(say, wait, true); return }
  last = Date.now()
  if (t.followers.length || now) { const v = viewRect(); sendLive({ t: 'view', desk: t.desk, view: { x: Math.round(v.x), y: Math.round(v.y), w: Math.round(v.w), h: Math.round(v.h), focus: focus?.id ?? null } }) }
}
onCamera(() => { if (mine()) say() })
useBoard.subscribe((s, p) => {
  if (s.focus?.id !== p.focus?.id || s.board !== p.board) say()
  const { following } = useTours.getState()
  if (following && s.board !== p.board && deskId(s.board) !== following) void unfollow()
})

/* ---------- Following ---------- */

let target: View | null = null, raf = 0, was = 0, focused: string | null = null
function glide(t: number) {
  const { following } = useTours.getState()
  raf = 0
  if (!following || !target || useBoard.getState().focus) return
  const s = Math.min(2, Math.max(0.1, Math.min(innerWidth / target.w, innerHeight / target.h))), to = { s, x: innerWidth / 2 - (target.x + target.w / 2) * s, y: innerHeight / 2 - (target.y + target.h / 2) * s }
  const k = 1 - Math.exp(-Math.min(60, t - was) / 85), near = Math.abs(to.x - camera.x) + Math.abs(to.y - camera.y) < 1 && Math.abs(to.s - camera.s) < .002
  was = t
  setCamera(near ? to : { s: camera.s + (to.s - camera.s) * k, x: camera.x + (to.x - camera.x) * k, y: camera.y + (to.y - camera.y) * k }, true)
  if (!near) raf = requestAnimationFrame(glide)
}
function goTo(v: View) {
  target = v
  if (v.focus !== focused) {
    focused = v.focus
    if (focused && useBoard.getState().blocks[focused]) focusOn(focused)
    else if (useBoard.getState().focus) leaveFocus()
  }
  if (!raf) { was = performance.now(); raf = requestAnimationFrame(glide) }
}
export async function follow(desk: number) {
  if (inApp()) return void toast('Tours go over the canvas. Switch to it with the icon at the bottom right to follow along.')
  if (isStacked()) return void toast('Tours need more room than a phone has. Open VoidSync on a computer to follow along.')
  const t = await api<Tour>('PUT', `/desks/${desk}/tour/follow`)
  switchBoard(keyOf(desk))
  focused = null
  useTours.setState(s => ({ all: { ...s.all, [desk]: t }, following: desk }))
  if (t.view) goTo(t.view)
}
function over() { target = null; focused = null; useTours.setState({ following: null }) }
export async function unfollow() {
  const { following } = useTours.getState()
  if (!following) return
  over()
  await api('DELETE', `/desks/${following}/tour/follow`).catch(() => {})
}
onSteer(() => {
  const { following } = useTours.getState()
  if (!following) return
  void unfollow()
  toast('You’re looking around on your own now.', { label: 'Follow again', run: () => void follow(following).catch(e => toast(errorText(e))) })
})

export const nameIn = (desk: number, user: number) => { const u = desks.use.getState().all[desk]?.members.find(m => m.id === user) ?? useSocial.getState().friends.find(f => f.id === user); return u ? called(u) : 'Someone' }
onLive(e => {
  if (e.t === 'tour-view') return e.desk === useTours.getState().following ? goTo(e.view) : undefined
  if (e.t !== 'tour') return
  const { all, following } = useTours.getState(), before = all[e.desk], next = { ...all }
  if (e.tour) next[e.desk] = e.tour; else delete next[e.desk]
  useTours.setState({ all: next })
  if (e.tour && leadIn(next)?.desk === e.desk && e.tour.followers.length > (before?.followers.length ?? 0)) say(true)
  if (!e.tour && mine() === e.desk && before?.by === me()) setMine(0)
  if (!e.tour && following === e.desk) { over(); toast('The tour is over. You can look around on your own now.') }
})
