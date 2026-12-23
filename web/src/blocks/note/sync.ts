/** Keeps a note's text with the board. On a shared board several people can write at once: everyone sends what they changed, and it's put together. */
import { useEffect, useRef } from 'react'
import { merge } from '../../../../shared/merge.ts'
import { api, errorText } from '../../lib/api.ts'
import { toast } from '../../state/ui.ts'
import type { Editor } from './Editor.ts'

const PAUSE = 250
/** Gives back what to call with new text. */
export function useNoteSync(editor: () => Editor | null, block: string, desk: number | null, text: string, rev: number, save: (text: string) => void) {
  const s = useRef({ base: text, rev, sending: false, timer: 0, late: null as { text: string; rev: number } | null, tried: 0 }).current, now = useRef({ block, desk, save })
  now.current = { block, desk, save }
  /** The server's version. What was typed here since the last one goes into it. */
  function take(next: string, r: number) {
    const e = editor()
    if (!e || r < s.rev) return
    const mine = e.text()
    s.rev = r
    e.setText(merge(s.base, mine, next))
    s.base = next
    if (e.text() !== next) later()
  }
  function later(ms = PAUSE) { if (!s.timer && !s.sending) s.timer = window.setTimeout(() => { s.timer = 0; void push() }, ms) }
  async function push() {
    const e = editor(), sent = e?.text()
    if (sent === undefined || sent === s.base || s.sending) return
    s.sending = true
    let wait = PAUSE
    try {
      const r = await api<{ text: string; rev: number }>('PUT', `/desks/${now.current.desk}/notes/${now.current.block}`, { base: s.base, text: sent })
      s.tried = 0; s.base = sent
      take(r.text, r.rev)
    } catch (err) {
      const code = (err as { status?: number }).status ?? 0
      // Removed or full: trying again won't help. Otherwise it's sent once the connection is back.
      if (code === 404 || code === 403) return
      if (code >= 400 && code < 500 && code !== 429) { if (!s.tried++) toast(errorText(err)) }
      wait = Math.min(15_000, 1500 * 2 ** s.tried++)
    } finally {
      s.sending = false
      const l = s.late
      s.late = null
      if (l && l.rev > s.rev) take(l.text, l.rev)
      if (editor() && editor()!.text() !== s.base) later(wait)
    }
  }
  useEffect(() => {
    if (!desk) return editor()?.setText(text)
    // While something is on its way, the answer to it comes first. Or else it would be put in twice.
    if (s.sending) s.late = { text, rev }; else if (rev > s.rev || (rev === s.rev && text !== s.base)) take(text, rev)
  }, [text, rev, desk])
  // Nothing is lost when the board is left while typing.
  const last = useRef<string | null>(null)
  useEffect(() => {
    const leave = () => { clearTimeout(s.timer); s.timer = 0; if (now.current.desk && last.current !== null && last.current !== s.base) void api('PUT', `/desks/${now.current.desk}/notes/${now.current.block}`, { base: s.base, text: last.current }, true).catch(() => {}) }
    addEventListener('pagehide', leave)
    return () => { removeEventListener('pagehide', leave); leave() }
  }, [])
  return (t: string) => { if (now.current.desk) { last.current = t; later() } else now.current.save(t) }
}
