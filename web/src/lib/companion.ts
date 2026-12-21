/** Talks to the companion extension, which reads the sites a web page isn't allowed to. */
import { create } from 'zustand'

/** `version` is null while no companion is connected to this page. `x` counts sign-ins and sign-outs on X. */
export const useCompanion = create<{ version: string | null; x: number }>(() => ({ version: null, x: 0 }))
const waiting = new Map<number, { ok: (answer: any) => void; no: (e: Error) => void }>()
let n = 0
let channel = 'request'

window.addEventListener('message', e => {
  if (e.source !== window || e.origin !== location.origin) return
  const d = e.data
  if (d?.voidsync === 'ready') {
    // Versions before 1.2 speak on their own channel. With both installed, the newer one does the work.
    if (d.v !== 2 && channel === 'request2') return
    channel = d.v === 2 ? 'request2' : 'request'
    return useCompanion.setState({ version: String(d.version) })
  }
  if (d?.voidsync === 'x') return useCompanion.setState(s => ({ x: s.x + 1 }))
  // The extension was updated or removed. A fresh one announces itself again.
  if (d?.voidsync === 'gone') { channel = 'request'; useCompanion.setState({ version: null }); window.postMessage({ voidsync: 'hello' }, location.origin) }
  if (d?.voidsync !== 'answer' && d?.voidsync !== 'gone') return
  const w = waiting.get(d.id)
  waiting.delete(d.id)
  if (!w) return
  if (d.voidsync === 'gone' || d.error) return w.no(new Error(d.error ?? 'The companion went away.'))
  if ('signedIn' in d) return w.ok(d.signedIn)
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
/** Gets X ready to be shown here, and tells whether you're signed in there. */
export const prepareX = (theme: string) => ask<boolean>({ x: theme })
