/** Patch notes: the whole CHANGELOG.md to scroll through, with small moving pictures. Which belong where: components/showcase/which.ts. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { RotateCcw, Search } from 'lucide-react'
import { demos } from '../components/showcase/changes.tsx'
import { demosOf, type DemoId } from '../components/showcase/which.ts'
import { marked, Small } from '../components/WhatsNew.tsx'
import { Toggle } from '../components/ui.tsx'
import { editionOf, isSmall, parseNotes, type Part, type Release } from '../lib/notes.ts'
import type { BlockProps } from './registry.ts'
import './patchnotes.css'

/** What a demo is drawn at, with some air. It's scaled to its place. */
const WIDE = 452, HIGH = 284
/** Only there while it's seen, so it starts when someone gets to it and dozens of others cost nothing. */
function Play({ id }: { id: DemoId }) {
  const box = useRef<HTMLButtonElement>(null), [seen, setSeen] = useState(false), [turn, setTurn] = useState(0), { name, play } = demos[id]
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setSeen(s => (s ? e.isIntersecting : e.intersectionRatio >= .4)), { threshold: [0, .4] })
    io.observe(box.current!)
    return () => io.disconnect()
  }, [])
  return (
    <button ref={box} type="button" className="change-demo" title="Play again" aria-label={`${name}. Play again`} onClick={() => setTurn(turn + 1)}>
      <span className={`stage is-${id}`} aria-hidden>{seen && <span className="demo" key={turn}>{play}</span>}</span><small>{name}<RotateCcw size={12} /></small>
    </button>
  )
}
function Section({ version, p, still }: { version: string; p: Part; still: boolean }) {
  const list = still ? [] : demosOf(version, p.title)
  return (
    <section>
      {p.title && <h4>{p.title}</h4>}
      {list.length > 0 && <div className="change-demos">{list.map(id => <Play key={id} id={id} />)}</div>}
      <ul>{p.points.map(x => <li key={x.text}>{marked(x.text)}{x.more.length > 0 && <ul>{x.more.map(m => <li key={m}>{marked(m)}</li>)}</ul>}</li>)}</ul>
    </section>
  )
}

const plain = (s: string) => s.replace(/[*`]/g, '').toLowerCase()
export function View({ config }: BlockProps) {
  const [all, setAll] = useState<Release[] | null>(null), [failed, setFailed] = useState(false), [q, setQ] = useState(''), [at, setAt] = useState(''), box = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null)
  useEffect(() => { let here = true; import('../../../CHANGELOG.md?raw').then(m => { if (here) setAll(parseNotes(m.default)) }, () => { if (here) setFailed(true) }); return () => { here = false } }, [])
  // Demos are drawn at one size. How many fit beside each other, and how large, follows the block.
  useLayoutEffect(() => {
    const el = box.current!, fit = () => {
      const w = el.clientWidth - 36, n = Math.max(1, Math.floor((w + 10) / 250)), one = Math.min(420, (w - (n - 1) * 10) / n)
      root.current!.style.setProperty('--one', `${one}px`); root.current!.style.setProperty('--s', String(one / WIDE)); root.current!.style.setProperty('--tall', `${one * HIGH / WIDE}px`)
    }
    const ro = new ResizeObserver(fit); ro.observe(el); fit()
    return () => ro.disconnect()
  }, [])
  const now = all ? (editionOf(all, __VERSION__) ?? all[0])?.version : undefined
  const words = plain(q.trim()).split(/\s+/).filter(Boolean)
  const list = useMemo(() => {
    if (!all || !words.length) return all ?? []
    const has = (s: string) => words.every(w => plain(s).includes(w))
    return all.flatMap(r => {
      if (has(`${r.version} ${r.date ?? ''}`)) return [r]
      const parts = r.parts.flatMap(p => { if (p.title && has(p.title)) return [p]; const points = p.points.filter(x => has([p.title, x.text, ...x.more].join(' '))); return points.length ? [{ ...p, points }] : [] })
      return parts.length ? [{ ...r, parts }] : []
    })
  }, [all, q])
  useEffect(() => { box.current!.scrollTop = 0 }, [q])
  // The version that's being read, for the list at the top.
  const read = () => { const el = box.current!, top = el.scrollTop + 60; setAt([...el.querySelectorAll<HTMLElement>('article')].findLast(a => a.offsetTop <= top)?.dataset.version ?? '') }
  /** What's never been in view only has a guessed height, so where it lies shifts while it's being drawn. */
  const jump = (version: string, left = 8) => {
    const el = box.current, a = el?.querySelector<HTMLElement>(`article[data-version="${version}"]`)
    if (!el || !a) return
    el.scrollTop = a.offsetTop
    if (left) requestAnimationFrame(() => jump(version, left - 1))
  }
  return (
    <div className="patchnotes" ref={root}>
      <header><span><Search size={14} /><input type="search" value={q} placeholder="Search changes" aria-label="Search changes" onChange={e => setQ(e.target.value)} /></span>
        <select aria-label="Go to an edition" value={list.some(r => r.version === at) ? at : list[0]?.version ?? ''} onChange={e => jump(e.target.value)}>{list.map(r => <option key={r.version} value={r.version}>{r.date ? `${r.version}, ${r.date.replace(/^(\w{3})\w*|, \d+$/g, '$1')}` : r.version}</option>)}</select></header>
      <div className="scroll" ref={box} onScroll={read}>
        {list.map(r => (
          <article key={r.version} data-version={r.version}>
            <h3>{r.date ?? `Version ${r.version}`}{r.date && <small>{r.version}</small>}{r.version === now && <em>You’re on it</em>}</h3>
            {r.parts.map((p, i) => isSmall(p) ? <Small key={`${i}${!!words.length}`} p={p} open={words.length > 0} /> : <Section key={i} version={r.version} p={p} still={config.demos === false} />)}
          </article>))}
        {all && !list.length && <p className="dim nothing">No change mentions that.</p>}
        {failed && <p className="dim nothing">The notes didn’t load. Reload the page to try again.</p>}
      </div>
    </div>
  )
}
export function Settings({ config, setConfig }: BlockProps) {
  return <Toggle label="Show demos" hint="Small moving pictures next to the changes. Click one to play it again." on={config.demos !== false} onChange={on => setConfig({ demos: on ? undefined : false })} />
}
