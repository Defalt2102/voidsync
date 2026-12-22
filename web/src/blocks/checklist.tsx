import { useEffect, useRef, useState, type CSSProperties, type DragEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowDown, ArrowUp, Check, ClipboardList, GripVertical, ListChecks, Plus, Trash2, X } from 'lucide-react'
import type { Checklist, ListItem } from '../../../shared/types.ts'
import { Head, Manage, Share, Start, type Kit } from '../components/Joint.tsx'
import { Avatar, IconButton, spring } from '../components/ui.tsx'
import { NOTE } from '../lib/drag.ts'
import { copyItem, offer, shareItem, type Item } from '../lib/menu.ts'
import { addItem, createList, editItem, joinList, listCall, needLists, removeItem, useLists } from '../state/lists.ts'
import { called } from '../state/social.ts'
import type { BlockProps } from './registry.ts'
import './checklist.css'

const kit: Kit<Checklist> = {
  noun: 'checklist', path: 'lists', example: 'Groceries, to watch, plans…', icon: ListChecks, detail: l => `${l.items.filter(i => i.done).length}/${l.items.length}`,
  create: createList, join: joinList, outgoing: list => ({ list }),
}
export function View({ config, setConfig }: BlockProps) {
  const list = useLists(s => s.lists[config.list]), all = useLists(s => s.lists), loaded = useLists(s => s.loaded)
  useEffect(needLists, [])
  if (!loaded) return null
  if (list) return <List key={list.id} list={list} />
  return <div className="scroll pad"><Start kit={kit} mine={all} gone={!!config.list} onPick={list => setConfig({ list })} /></div>
}
export function Settings({ config, setConfig }: BlockProps) {
  const all = useLists(s => s.lists)
  return <Manage kit={kit} mine={all} id={config.list} onPick={list => setConfig({ list })} />
}

/** The entry being dragged. Browsers don't tell while it's still in the air. */
let held: { list: number; id: string } | null = null

function List({ list }: { list: Checklist }) {
  const [share, setShare] = useState(false)
  const [text, setText] = useState('')
  const [mark, setMark] = useState<{ id: string; after: boolean } | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const open = list.items.filter(i => !i.done), done = list.items.filter(i => i.done)
  const all = list.items.length, part = all ? done.length / all : 0

  async function add(raw: string) {
    const lines = raw.split('\n').map(l => l.trim().slice(0, 300)).filter(Boolean)
    if (!lines.length) return
    setText('')
    requestAnimationFrame(() => { const el = body.current?.querySelector('.items'); if (el) body.current!.scrollTo({ top: el.clientHeight, behavior: 'smooth' }) })
    const ok = await Promise.all(lines.map(l => addItem(list.id, l)))
    const lost = lines.filter((_, i) => !ok[i])
    if (lost.length) setText(t => t || lost.join(' ').slice(0, 300))
  }
  /** Puts an entry before the one at `index` of the open ones. */
  function move(id: string, index: number) {
    const rest = open.filter(i => i.id !== id), a = rest[index - 1]?.pos, b = rest[index]?.pos
    editItem(list.id, id, { pos: a === undefined ? (b ?? 1) - 1 : b === undefined ? a + 1 : (a + b) / 2 })
  }
  function over(e: DragEvent, i: ListItem) {
    if (held?.list !== list.id) return
    e.preventDefault(); e.stopPropagation()
    const r = e.currentTarget.getBoundingClientRect(), after = e.clientY > r.y + r.height / 2
    if (mark?.id !== i.id || mark.after !== after) setMark({ id: i.id, after })
  }
  function drop(e: DragEvent) {
    if (!held || !mark || held.list !== list.id) return
    e.preventDefault()
    const rest = open.filter(i => i.id !== held!.id), at = rest.findIndex(i => i.id === mark.id)
    if (at >= 0) move(held.id, at + +mark.after)
    setMark(null)
  }
  // As it's shown: what's open first, then what's finished.
  const copy: Item = { ...copyItem('Copy checklist', [...open, ...done].map(i => `- ${i.text}`).join('\n')), icon: ClipboardList }
  const row = (i: ListItem, n: number) => (
    <Row key={i.id} list={list} item={i} mark={mark?.id === i.id && held?.id !== i.id ? (mark.after ? 'after' : 'before') : ''}
      onDragOver={e => { if (!i.done) over(e, i) }} onDragEnd={() => { held = null; setMark(null) }}
      up={!i.done && n > 0 ? () => move(i.id, n - 1) : undefined} down={!i.done && n < open.length - 1 ? () => move(i.id, n + 1) : undefined} />
  )
  return (
    <div className="checklist joint" onContextMenu={e => offer(e, [shareItem({ attachment: { list: list.id } }), all > 0 && copy, copyItem('Copy code', list.code), done.length > 0 && { label: 'Clear finished', icon: Trash2, run: () => void listCall('DELETE', `${list.id}/done`) }])}>
      <Head kit={kit} it={list} share={share} onShare={setShare}>
        {all > 0 && <IconButton label="Copy checklist" onClick={() => copy.run!()}><ClipboardList size={16} /></IconButton>}
      </Head>
      <div className={`progress ${part === 1 ? 'full' : ''}`} role="progressbar" aria-label="Finished" aria-valuemin={0} aria-valuemax={all} aria-valuenow={done.length}><i style={{ transform: `scaleX(${part})` }} /></div>
      {share && <Share kit={kit} it={list} />}
      <div className="scroll" ref={body} onDrop={drop} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setMark(null) }}>
        {!all && <div className="state"><p className="dim">Nothing on it yet. Add the first entry below.</p></div>}
        {/* One list, so an entry someone is typing in survives being ticked by a friend. */}
        <ul className="items"><AnimatePresence initial={false}>
          {open.map(row)}
          {done.length > 0 && <motion.li key="finished" className="finished-head" layout="position" transition={spring}><span>{open.length ? `Finished, ${done.length} of ${all}` : 'All done'}</span><button type="button" onClick={() => void listCall('DELETE', `${list.id}/done`)}>Clear</button></motion.li>}
          {done.map(row)}
        </AnimatePresence></ul>
      </div>
      <form className="add" onSubmit={e => { e.preventDefault(); void add(text) }}>
        <input className="grow" value={text} maxLength={300} placeholder="Add an entry" aria-label="Add an entry" onChange={e => setText(e.target.value)}
          onPaste={e => { const t = e.clipboardData.getData('text/plain'); if (t.trim().includes('\n')) { e.preventDefault(); void add(t.split('\n').slice(0, 100).map(l => l.replace(/^\s*[*•-]\s+/, '')).join('\n')) } }} />
        <button className="send" aria-label="Add" disabled={!text.trim()}><Plus size={19} /></button>
      </form>
    </div>
  )
}

const Row = ({ list, item, mark, up, down, onDragOver, onDragEnd }: {
  list: Checklist; item: ListItem; mark: string; up?: () => void; down?: () => void; onDragOver: (e: DragEvent) => void; onDragEnd: () => void
}) => {
  const [draft, setDraft] = useState<string | null>(null)
  const who = item.done && list.members.length > 1 ? list.members.find(m => m.id === item.by) : undefined
  function commit() {
    const t = draft?.replace(/\s*\n\s*/g, ' ').trim()
    if (t && t !== item.text) editItem(list.id, item.id, { text: t })
    else if (t === '') removeItem(list.id, item.id)
    setDraft(null)
  }
  return (
    <motion.li layout="position" className={`${item.done ? 'done' : ''} ${mark}`} initial={{ opacity: 0, y: 14, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.14 } }} transition={spring}
      onDragOver={onDragOver} onContextMenu={e => offer(e, [up && { label: 'Move up', icon: ArrowUp, run: up }, down && { label: 'Move down', icon: ArrowDown, run: down }, copyItem('Copy entry', item.text), { label: 'Remove entry', icon: Trash2, danger: true, run: () => removeItem(list.id, item.id) }])}>
      <span className="handle" draggable={!item.done} aria-hidden onDragEnd={onDragEnd}
        onDragStart={e => { held = { list: list.id, id: item.id }; e.dataTransfer.setData(NOTE, item.text); e.dataTransfer.effectAllowed = 'copyMove'; const li = e.currentTarget.closest('li')!; e.dataTransfer.setDragImage(li, 12, li.clientHeight / 2) }}><GripVertical size={14} /></span>
      <button type="button" className="tick" role="checkbox" aria-checked={item.done} aria-label={item.text} onClick={() => editItem(list.id, item.id, { done: !item.done })}>
        {item.done && <><Check size={14} strokeWidth={3} />{Array.from({ length: 6 }, (_, n) => <i key={n} style={{ '--n': n } as CSSProperties} />)}</>}</button>
      <textarea rows={1} value={draft ?? item.text} maxLength={300} aria-label={`Edit “${item.text}”`} onChange={e => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur() } else if (e.key === 'Escape') { e.stopPropagation(); setDraft(null) } }} />
      {who && <span title={`Checked by ${called(who)}`}><Avatar user={who} size={20} /></span>}
      <IconButton label="Remove entry" onClick={() => removeItem(list.id, item.id)}><X size={15} /></IconButton>
    </motion.li>
  )
}
