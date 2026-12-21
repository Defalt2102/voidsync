/** Release notes, shown once after an update. Your account remembers the version, so other devices stay quiet. */
import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { newer, parseNotes, unseen, type Release } from '../lib/notes.ts'
import { updateMe, useSession } from '../state/session.ts'
import { useUI } from '../state/ui.ts'
import { IconButton } from './ui.tsx'
import './whats-new.css'

/** The changelog's bold and code marks. */
const marked = (s: string) => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((p, i) => (p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p.startsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : p))

export function WhatsNew() {
  const seen = useSession(s => s.me!.seen), asked = useUI(s => s.notes)
  const updated = !seen || newer(__VERSION__, seen)
  const open = updated || asked
  const [list, setList] = useState<Release[]>([])
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!open) return dialog.current!.close()
    let here = true
    import('../../../CHANGELOG.md?raw').then(m => {
      if (!here) return
      const all = parseNotes(m.default), news = updated ? unseen(all, __VERSION__, seen) : all
      setList(news)
      if (news.length && !dialog.current!.open) dialog.current!.showModal()
    }, () => {})
    return () => { here = false }
  }, [open, updated, seen])
  function close() {
    useUI.setState({ notes: false })
    if (updated) void updateMe({ seen: __VERSION__ })
  }
  return (
    <dialog ref={dialog} className="whats-new" aria-labelledby="whats-new" onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === e.currentTarget) close() }}>
      <div className="notes">
        <header><h2 id="whats-new">What’s new</h2><IconButton label="Close" onClick={close}><X size={20} /></IconButton></header>
        <div className="scroll">
          {list.map(r => <section key={r.version}><h3>Version {r.version}</h3><ul>{r.items.map(i => <li key={i}>{marked(i)}</li>)}</ul></section>)}
        </div>
        <button className="btn primary" autoFocus onClick={close}>Got it</button>
      </div>
    </dialog>
  )
}
