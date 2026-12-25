/**
 * What arrows can do, and a way to connect blocks right there. Everything comes from shared/wires.ts: a new entry there shows up here by itself,
 * is found by the search, and gets its place under its topic. Opened from an arrow's settings, a block's right-click menu, or Ctrl+K.
 */
import { useMemo, useRef, useState, type ComponentType } from 'react'
import { ArrowRight, Check, ChevronDown, Plus, Search, X } from 'lucide-react'
import { doing, TOPICS, WIRES, type Topic, type Wire } from '../../../shared/wires.ts'
import type { Block, BlockType } from '../../../shared/types.ts'
import { meta } from '../blocks/meta.ts'
import { registry } from '../blocks/registry.ts'
import { arrowsFrom } from '../lib/arrows.ts'
import { useOverlay } from '../lib/overlay.ts'
import { connect, readArrow, useArrows, writeArrow } from '../state/arrows.ts'
import { addBlock, flyTo, isStacked, offered, useBoard } from '../state/board.ts'
import { deskId } from '../state/desks.ts'
import { useSession } from '../state/session.ts'
import { toast, useUI } from '../state/ui.ts'
import { chatFor, useChats } from '../state/wires.ts'
import { IconButton } from './ui.tsx'
import './connections.css'

const nameOf = (b: Block) => b.title || meta[b.type].name
const Icon = ({ type, size = 18 }: { type: BlockType; size?: number }) => { const I = registry[type].icon as ComponentType<{ size?: number }>; return <I size={size} /> }
const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()

export function Connections() {
  const open = useUI(s => s.wires), dialog = useRef<HTMLDialogElement>(null), close = () => useUI.setState({ wires: null })
  useOverlay(dialog, !!open, close)
  return <dialog ref={dialog} className="wires" aria-labelledby="wires" onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === e.currentTarget) close() }}>{open && <Guide about={open === true ? null : open} close={close} />}</dialog>
}

function Guide({ about, close }: { about: string | null; close: () => void }) {
  const blocks = useBoard(s => s.blocks), shared = !!deskId(useBoard(s => s.board)), admin = useSession(s => !!s.me!.admin), it = about ? blocks[about] : undefined
  const [q, setQ] = useState(''), [topic, setTopic] = useState<Topic | 'all'>('all'), [open, setOpen] = useState<string | null>(null)
  const all = useMemo(() => {
    // Each board has its own kinds of chats, and some blocks are only for admins.
    const may = new Set<BlockType>([...offered(), ...Object.values(blocks).map(b => b.type)])
    const here = (types: BlockType[]) => types.filter(t => may.has(t) && t !== (shared ? 'chat' : 'deskchat'))
    return WIRES.filter(w => admin || !w.admin).map(w => ({ w, from: here(w.from), to: here(w.to) })).filter(x => x.from.length && x.to.length)
  }, [blocks, shared, admin])
  const words = fold(q.trim()).split(/\s+/).filter(Boolean), topics = (Object.keys(TOPICS) as Topic[]).filter(t => all.some(x => x.w.topic === t))
  const found = all.filter(({ w, from, to }) => (topic === 'all' || w.topic === topic) && (!words.length || (s => words.every(x => s.includes(x)))(fold([w.name, w.text, w.also, TOPICS[w.topic], ...[...from, ...to].map(t => meta[t].name)].join(' ')))))
  const mine = it ? found.filter(x => x.from.includes(it.type) || x.to.includes(it.type)) : [], rest = found.filter(x => !mine.includes(x))
  const row = (x: (typeof all)[number]) => <Row key={x.w.id} {...x} it={mine.includes(x) ? it : undefined} open={open === x.w.id} onOpen={() => setOpen(open === x.w.id ? null : x.w.id)} close={close} />
  return (
    <div>
      <header><div><h2 id="wires">What arrows can do</h2><p>Point at a block and drag one of the dots on its edge to another block. Between these, the arrow also does something.</p></div><IconButton label="Close" onClick={close}><X size={19} /></IconButton></header>
      <div className="wires-find"><Search size={15} /><input type="search" value={q} data-first placeholder="Search by block or by what should happen" aria-label="Search connections" onChange={e => setQ(e.target.value)} /></div>
      {topics.length > 1 && <div className="wires-topics" role="group" aria-label="Topic">{(['all', ...topics] as const).map(t => <button key={t} type="button" aria-pressed={topic === t} onClick={() => setTopic(t)}>{t === 'all' ? 'All' : TOPICS[t]}</button>)}</div>}
      <div className="wires-list">
        {it && mine.length > 0 && <section><h3>With “{nameOf(it)}”</h3><ul>{mine.map(row)}</ul></section>}
        {it && !mine.length && !words.length && topic === 'all' && <p className="dim">Arrows at “{nameOf(it)}” are only for show so far. These do more:</p>}
        {topics.map(t => { const list = rest.filter(x => x.w.topic === t); return list.length > 0 && <section key={t}><h3>{TOPICS[t]}</h3><ul>{list.map(row)}</ul></section> })}
        {!found.length && <p className="dim none">Nothing like that yet. If you’d like it, tell us with the suggestions block.</p>}
      </div>
    </div>
  )
}

const kinds = (types: BlockType[]) => types.map(t => meta[t].name).join(', ').replace(/, ([^,]*)$/, ' or $1')
function Row({ w, from, to, it, open, onOpen, close }: { w: Wire; from: BlockType[]; to: BlockType[]; /** The block that was asked about. */ it?: Block; open: boolean; onOpen: () => void; close: () => void }) {
  const blocks = useBoard(s => s.blocks)
  // One of them is given, so the other side can't be the same kind.
  const starts = it && from.includes(it.type) ? [it.type] : from, ends = it && !from.includes(it.type) ? [it.type] : to.filter(t => starts.some(s => s !== t))
  const on = Object.values(blocks).flatMap(b => arrowsFrom(b).filter(a => blocks[a.to] && doing(b, a, blocks[a.to])?.id === w.id && (!it || b.id === it.id || a.to === it.id)).map(a => [b, blocks[a.to]] as const))
  return (
    <li className={open ? 'open' : ''}>
      <button type="button" className="wire" aria-expanded={open} onClick={onOpen}>
        <span className="pair" aria-hidden><i><Icon type={starts[0]} /></i><ArrowRight size={15} /><i><Icon type={ends.find(t => t !== starts[0]) ?? ends[0]} /></i></span>
        <span className="what"><b>{w.name}</b><small>{starts.length > 1 && starts.join() === ends.join() ? `Between ${kinds(starts).replace(/ or ([^,]*)$/, ' and $1')}` : `${kinds(starts)} to ${kinds(ends)}`}</small></span>
        {on.length > 0 && <em><Check size={14} />On</em>}<ChevronDown size={17} className="more" />
      </button>
      {open && <div className="wire-more"><p>{w.text}</p>{w.tips && <ul>{w.tips.map(t => <li key={t}>{t}</li>)}</ul>}
        {on.length > 0 && <div className="on-now">{on.map(([a, b]) => <button key={a.id + b.id} type="button" className="btn" title="Go there" onClick={() => { close(); flyTo(a) }}><Check size={15} />{nameOf(a)}<ArrowRight size={13} />{nameOf(b)}</button>)}</div>}
        {isStacked() ? <small>Arrows are drawn on a bigger screen. What they do goes on here as well.</small> : <Make w={w} from={starts} to={ends} it={it} done={on.map(([a, b]) => `${a.id}>${b.id}`)} />}
      </div>}
    </li>
  )
}

/** Two blocks to choose, or new ones, and the button. */
function Make({ w, from, to, it, done }: { w: Wire; from: BlockType[]; to: BlockType[]; it?: Block; done: string[] }) {
  const blocks = useBoard(s => s.blocks), chats = useChats(), may = offered()
  const choices = (types: BlockType[]) => (it && types.length === 1 && types[0] === it.type ? [{ id: it.id, name: nameOf(it) }] : [
    ...Object.values(blocks).filter(b => types.includes(b.type) && !b.config.pin).sort((a, b) => b.z - a.z).map(b => ({ id: b.id, name: nameOf(b) })),
    ...types.filter(t => may.includes(t) && !(t === 'deskchat' && Object.values(blocks).some(b => b.type === t))).map(t => ({ id: `+${t}`, name: `New: ${meta[t].name}` }))])
  const kind = (id: string) => (id[0] === '+' ? id.slice(1) : blocks[id]?.type), starts = choices(from), ends = choices(to)
  // First what's there and isn't connected yet.
  const free = (a: string, b: string) => kind(a) !== kind(b) && !done.includes(`${a}>${b}`)
  const [pick, setPick] = useState<[string, string] | null>(null), [chat, setChat] = useState<number | null>(null)
  const pairs = starts.flatMap(a => ends.map(b => [a.id, b.id] as [string, string])).filter(([a, b]) => free(a, b)).sort((a, b) => a.join().split('+').length - b.join().split('+').length)
  const [a, b] = pick && pairs.some(p => p[0] === pick[0] && p[1] === pick[1]) ? pick : pairs[0] ?? []
  if (!a || !b) return null
  const ofChat = w.chat && [kind(a), kind(b)].includes('chat')
  const auto = ofChat ? chatFor(blocks[a] ?? { type: kind(a), config: {} } as Block, blocks[b] ?? { type: kind(b), config: {} } as Block) : undefined
  function go() {
    const make = (id: string) => (id[0] === '+' ? addBlock(id.slice(1) as BlockType) : id), from = make(a), to = from && make(b)
    if (!from || !to) return
    connect(from, to, { x: 0, y: 0 }, undefined, false, w.id)
    const made = useArrows.getState().open
    useArrows.setState({ open: null })
    if (!made) return
    const it = readArrow(made.from, made.id), talk = chat ?? auto
    if (it && ofChat && talk) writeArrow(made.from, made.id, { ...it, chat: talk })
    setPick(null)
    toast(`Connected. ${w.name} is on.`)
  }
  const side = (list: { id: string; name: string }[], value: string, label: string, change: (id: string) => void) => (list.length === 1 ? <span className="only">{list[0].name}</span>
    : <select aria-label={label} value={value} onChange={e => change(e.target.value)}>{list.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>)
  return (
    <div className="wire-make">
      <div>{side(starts, a, 'From', x => setPick([x, free(x, b) ? b : ends.find(e => free(x, e.id))?.id ?? b]))}<ArrowRight size={16} aria-label="to" />{side(ends, b, 'To', x => setPick([free(a, x) ? a : starts.find(s => free(s.id, x))?.id ?? a, x]))}</div>
      {ofChat && (chats.length ? <label><span>Chat</span><select value={chat ?? auto ?? ''} onChange={e => setChat(+e.target.value)}>{chats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label> : <small>You need a chat for this. Add a friend first.</small>)}
      <button type="button" className="btn primary" disabled={ofChat && !chats.length} onClick={go}><Plus size={16} />Connect</button>
    </div>
  )
}
