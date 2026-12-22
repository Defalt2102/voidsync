/** Release notes, shown once after an update. Your account remembers the version, so other devices stay quiet. */
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { newer, parseNotes, unseen, type Release } from '../lib/notes.ts'
import { updateMe, useSession } from '../state/session.ts'
import { useUI } from '../state/ui.ts'
import { IconButton } from './ui.tsx'
import './whats-new.css'

/** The changelog's bold and code marks. */
const marked = (s: string) => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((p, i) => (p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p.startsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : p))

/** Only the newest is unfolded. The others say in a line what they were about. */
function Notes({ r, open }: { r: Release; open: boolean }) {
  const about = r.parts.map(p => p.title).filter(Boolean).join(', ') || r.parts[0]?.points[0]?.text.replace(/[*`]/g, '')
  return (
    <details open={open}>
      <summary><h3>Version {r.version}</h3><span>{about}</span><ChevronDown size={16} /></summary>
      {r.parts.map((p, i) => (
        <section key={i}>{p.title && <h4>{p.title}</h4>}
          <ul>{p.points.map(x => <li key={x.text}>{marked(x.text)}{x.more.length > 0 && <ul>{x.more.map(m => <li key={m}>{marked(m)}</li>)}</ul>}</li>)}</ul></section>))}
    </details>
  )
}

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
      // An update without notes counts as read.
      if (updated && !news.length) void updateMe({ seen: __VERSION__ })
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
          {list.map((r, i) => <Notes key={r.version} r={r} open={!i} />)}
        </div>
        <button className="btn primary" autoFocus onClick={close}>Got it</button>
      </div>
    </dialog>
  )
}
