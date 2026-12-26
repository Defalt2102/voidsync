/** Talks to the companion extension, which reads the sites a web page isn't allowed to. */
import { create } from 'zustand'

/** `version` is null while no companion is connected to this page. `x` counts sign-ins and sign-outs on X.
 * `starts` counts when the companion was updated or restarted with this page open. */
export const useCompanion = create<{ version: string | null; x: number; /** Counts what was sent here from other sites, see state/parcel.ts. */ sent: number; starts: number; /** A stream whose reminder was just clicked. */ open?: { url: string }; /** Where a notification about something sent leads. */ go?: { to: string }; /** Counts when its key for sending stopped working. */ keyless: number }>(() => ({ version: null, x: 0, sent: 0, starts: 0, keyless: 0 }))
const waiting = new Map<number, { ok: (answer: any) => void; no: (e: Error) => void }>()
let n = 0
let channel = 'request'
let greeted = Date.now()

window.addEventListener('message', e => {
  if (e.source !== window || e.origin !== location.origin) return
  const d = e.data
  if (d?.voidsync === 'ready') {
    // Versions before 1.2 speak on their own channel. With both installed, the newer one does the work.
    if (d.v !== 2 && channel === 'request2') return
    channel = d.v === 2 ? 'request2' : 'request'
    // It says so by itself only when it's new here. What it put into X's page before is dead then.
    const anew = Date.now() - greeted > 5000
    greeted = Date.now()
    return useCompanion.setState(s => ({ version: String(d.version), starts: s.starts + (anew ? 1 : 0) }))
  }
  if (d?.voidsync === 'open' && typeof d.url === 'string') return useCompanion.setState({ open: { url: d.url } })
  if (d?.voidsync === 'go' && typeof d.to === 'string') return useCompanion.setState({ go: { to: d.to } })
  if (d?.voidsync === 'keyless') return useCompanion.setState(s => ({ keyless: s.keyless + 1 }))
  if (d?.voidsync === 'sent') return useCompanion.setState(s => ({ sent: s.sent + 1 }))
  if (d?.voidsync === 'x') return useCompanion.setState(s => ({ x: s.x + 1 }))
  // The extension was updated or removed. A fresh one announces itself again.
  if (d?.voidsync === 'gone') { channel = 'request'; useCompanion.setState({ version: null }); greeted = Date.now(); window.postMessage({ voidsync: 'hello' }, location.origin) }
  if (d?.voidsync !== 'answer' && d?.voidsync !== 'gone') return
  const w = waiting.get(d.id)
  waiting.delete(d.id)
  if (!w) return
  if (d.voidsync === 'gone' || d.error) return w.no(new Error(d.error ?? 'The companion went away.'))
  if ('signedIn' in d) return w.ok(d.signedIn)
  if ('reminders' in d) return w.ok(d.reminders)
  if ('parcel' in d) return w.ok(d.parcel)
  if ('courier' in d) return w.ok(d.courier)
  const body = d.base64 === undefined ? d.text : Uint8Array.from(atob(d.base64), c => c.charCodeAt(0))
  w.ok(new Response([204, 304].includes(d.status) ? null : body, { status: d.status, headers: { 'Content-Type': d.type, ...(d.url ? { 'X-Final-Url': d.url } : {}) } }))
})
window.postMessage({ voidsync: 'hello' }, location.origin)

function ask<T>(what: object): Promise<T> {
  return new Promise((ok, no) => {
    const id = ++n
    waiting.set(id, { ok, no })
    setTimeout(() => { if (waiting.delete(id)) no(new Error('The companion didn’t answer.')) }, 25_000)
    window.postMessage({ voidsync: channel, id, ...what }, location.origin)
  })
}
export const viaCompanion = (url: string, headers?: Record<string, string>, article = false) => ask<Response>({ url, headers, article })
/** Replaces what the companion reminds of. Takes version 1.7. */
export const setReminders = (reminders: object[]) => ask<number>({ reminders })
/** A picture or link sent from another site, once. Takes version 1.11. */
export const takeSent = () => ask<{ picture?: { type: string; base64: string; name?: string }; pictures?: { type: string; base64: string; name?: string }[]; src?: string; link?: string; title?: string } | null>({ take: true })
/** The latest chats for its right-click menu, and its key for sending there. Tells whether it has one for this person. Takes version 1.12. */
export const tellCourier = (courier: { user: number; chats: { id: number; name: string }[]; key?: string }) => ask<boolean>({ courier })
/** Gets X ready to be shown here, and tells whether you're signed in there. */
export const prepareX = (theme: string) => ask<boolean>({ x: theme })
