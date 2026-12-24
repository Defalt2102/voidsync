/** Notifications of this browser while VoidSync is closed. The server sends them (server/push.ts), public/sw.js shows them. */
import { create } from 'zustand'
import { api, get } from '../lib/api.ts'
import { useCompanion } from '../lib/companion.ts'
import { canRemind } from '../lib/reminding.ts'
import { worker } from '../lib/worker.ts'
import { useSession } from './session.ts'

const KEY = 'voidsync-push'
const wanted = () => { try { return localStorage.getItem(KEY) === 'on' } catch { return false } }
const want = (on: boolean) => { try { if (on) localStorage.setItem(KEY, 'on'); else localStorage.removeItem(KEY) } catch { /* private mode */ } }
export const canPush = () => window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
export const usePush = create<{ on: boolean }>(() => ({ on: canPush() && wanted() && Notification.permission === 'granted' }))

const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const text = (b: ArrayBuffer | null) => btoa(String.fromCharCode(...new Uint8Array(b!))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
async function subscribe() {
  const home = await worker()
  if (!home) throw new Error('This browser didn’t let VoidSync work in the background. Reload the page and try again.')
  await navigator.serviceWorker.ready
  const { key } = await get<{ key: string }>('/push')
  let sub = await home.pushManager.getSubscription()
  // Made for another VoidSync that was at this address before.
  if (sub?.options.applicationServerKey && text(sub.options.applicationServerKey) !== key) { await sub.unsubscribe(); sub = null }
  sub ??= await home.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) })
  await api('PUT', '/push', { endpoint: sub.endpoint, p256dh: text(sub.getKey('p256dh')), auth: text(sub.getKey('auth')), companion: canRemind(useCompanion.getState().version) })
}
/** Asks for the permission if need be. Says what's wrong if it can't be turned on. */
export async function pushOn(): Promise<string | null> {
  if (!canPush()) return 'This browser can’t do that here.'
  if (Notification.permission !== 'granted' && await Notification.requestPermission() !== 'granted') return Notification.permission === 'denied' ? 'Your browser blocks notifications for VoidSync. Allow them in the site settings, next to the address.' : null
  try { await subscribe(); want(true); usePush.setState({ on: true }); return null } catch (e) {
    return (e as Error).name === 'AbortError' ? `Your browser’s own notification service said no.${'brave' in navigator ? ' In Brave, turn on “Use Google services for push messaging” in the settings under Privacy.' : ' Try again later, or in another browser.'}` : (e as Error).message
  }
}
export async function pushOff() {
  want(false); usePush.setState({ on: false })
  const sub = await (await worker())?.pushManager?.getSubscription()
  if (!sub) return
  await api('DELETE', '/push', { endpoint: sub.endpoint }).catch(() => {})
  await sub.unsubscribe().catch(() => {})
}
/** Browsers renew these now and then, and people sign out and in again. */
const renew = () => { if (usePush.getState().on && useSession.getState().me) subscribe().catch(() => {}) }
useSession.subscribe((s, p) => { if (s.me && s.me.id !== p.me?.id) renew() })
useCompanion.subscribe((s, p) => { if (canRemind(s.version) !== canRemind(p.version)) renew() })
