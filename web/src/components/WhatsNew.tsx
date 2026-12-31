/** Release notes, or for a big release a tour (Showcase.tsx), shown once after an update. Your account remembers the version, so other devices stay quiet. */
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Sparkles, X } from 'lucide-react'
import { part } from '../lib/fresh.ts'
import { editionOf, gists, isSmall, newer, parseNotes, unseen, type Part, type Release } from '../lib/notes.ts'
import { updateMe, useSession } from '../state/session.ts'
import { useInLine } from '../state/queue.ts'
import { useUI } from '../state/ui.ts'
import { IconButton } from './ui.tsx'
import { Well } from './Well.tsx'
import './whats-new.css'

/** The release that has a tour. Whoever comes from an older one sees it, once. */
const TOUR = '1.54.0'
/** The one that brought the first steps, which only new people see by themselves. */
const STEPS = '1.59.0'
/** The one that brought decorations. Its popup shows them on one's own profile, instead of the notes. */
const LOOKS = '1.93.0'
const Debut = lazy(() => part(() => import('./flair/Debut.tsx')))
const Showcase = lazy(() => part(() => import('./Showcase.tsx')))

/** The changelog's bold and code marks. */
export const marked = (s: string) => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((p, i) => (p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p.startsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : p))

/** Bugfixes, for whoever wants to know. */
export const Small = ({ p, open }: { p: Part; open?: boolean }) => <details className="bugfixes" open={open}><summary>{p.title}<small>{p.points.length}</small><ChevronDown size={13} /></summary><ul>{p.points.map(x => <li key={x.text}>{marked(x.text)}</li>)}</ul></details>

/** What one edition brought. `again`: buttons for what it can show once more. */
const Edition = ({ r, again }: { r: Release; again: ReactNode }) => <>
  {again}
  {r.parts.map((p, i) => isSmall(p) ? <Small key={i} p={p} /> : (
    <section key={i}>{p.title && <h4>{p.title}</h4>}
      <ul>{p.points.map(x => <li key={x.text}>{marked(x.text)}{x.more.length > 0 && <ul>{x.more.map(m => <li key={m}>{marked(m)}</li>)}</ul>}</li>)}</ul></section>))}
</>
/** What an edition is about, in a line. */
const about = (r: Release) => (r.tags.length ? r.tags : gists(r)).join(', ') || r.parts[0]?.points[0]?.text.replace(/[*`]/g, '')

export function WhatsNew() {
  const seen = useSession(s => s.me!.seen), asked = useUI(s => s.notes)
  const updated = !seen || newer(__VERSION__, seen)
  const due = !!seen && newer(TOUR, seen) && !newer(TOUR, __VERSION__), [toured, setToured] = useState(false), [touring, setTouring] = useState(false), tour = (due && !toured && !asked) || touring
  const [tried, setTried] = useState(false), [retry, setRetry] = useState(false), debut = !tour && (retry || (!!seen && newer(LOOKS, seen) && !newer(LOOKS, __VERSION__) && !tried && !asked))
  const wanted = (updated || asked) && !tour && !debut
  const [list, setList] = useState<Release[]>([]), [marks, setMarks] = useState<{ tour?: string; steps?: string; looks?: string }>({})
  const dialog = useRef<HTMLDialogElement>(null), /** Has the focus, so the arrow keys scroll. */ scroll = useRef<HTMLDivElement>(null), mine = useInLine('notes', tour || debut || (wanted && list.length > 0), asked || touring || retry), open = mine && wanted
  useEffect(() => { const d = dialog.current!; if (!open) d.close(); else if (!d.open) { d.showModal(); scroll.current!.focus() } }, [open])
  useEffect(() => {
    if (!wanted) return
    let here = true
    import('../../../CHANGELOG.md?raw').then(m => {
      if (!here) return
      const all = parseNotes(m.default), news = asked || !updated ? all : unseen(all, __VERSION__, seen).filter(r => !toured || r.version !== TOUR)
      setList(news); setMarks({ tour: editionOf(all, TOUR)?.version, steps: editionOf(all, STEPS)?.version, looks: editionOf(all, LOOKS)?.version })
      // An update without notes counts as read.
      if (updated && !news.length) void updateMe({ seen: __VERSION__ })
    }, () => {})
    return () => { here = false }
  }, [wanted, updated, seen, asked, toured])
  function close() {
    useUI.setState({ notes: false })
    if (updated) void updateMe({ seen: __VERSION__ })
  }
  /** What an edition brought that can be seen again. */
  const again = (r: Release) => <>
    {r.version === marks.tour && <button type="button" className="btn tour-again" onClick={() => { useUI.setState({ notes: false }); setTouring(true) }}><Sparkles size={15} />Show me around</button>}
    {r.version === marks.looks && <button type="button" className="btn tour-again" onClick={() => { useUI.setState({ notes: false }); setRetry(true) }}><Sparkles size={15} />Try the looks on</button>}
    {r.version === marks.steps && <button type="button" className="btn tour-again" onClick={() => { close(); useUI.setState({ welcome: true }) }}><Sparkles size={15} />Take the first steps</button>}
  </>
  return (<>
    {mine && debut && <Suspense fallback={null}><Debut onClose={() => { setTried(true); setRetry(false); close() }} onNotes={() => { setTried(true); setRetry(false); useUI.setState({ notes: true }) }} /></Suspense>}
    {mine && tour && <Suspense fallback={null}><Showcase onClose={() => { setToured(true); setTouring(false) }} onNotes={() => { setToured(true); setTouring(false); useUI.setState({ notes: true }) }} /></Suspense>}
    <dialog ref={dialog} className="whats-new" aria-labelledby="whats-new" onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === e.currentTarget) close() }}>
      <div className="notes">
        <header>
          {open && <Well out />}
          <h2 id="whats-new">What’s new</h2>
          {list[0] && <p>Version {list[0].version}{list[0].date && `, ${list[0].date}`}</p>}
          <IconButton label="Close" onClick={close}><X size={20} /></IconButton>
        </header>
        <div className="scroll" ref={scroll} tabIndex={-1}>
          {list[0] && <Edition r={list[0]} again={again(list[0])} />}
          {list.length > 1 && <div className="before"><h3>Before that</h3>
            {list.slice(1).map(r => <details key={r.version}><summary><b>{r.version}</b><span>{about(r)}</span><ChevronDown size={16} /></summary><Edition r={r} again={again(r)} /></details>)}</div>}
        </div>
        <footer><button className="btn primary" onClick={close}>Got it</button></footer>
      </div>
    </dialog></>
  )
}
