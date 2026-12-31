/** Tier list: artworks, characters and shows, dragged into rows from S to F, alone or with friends. */
import { useEffect, useRef, useState, type CSSProperties, type DragEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowUp, ExternalLink, EyeOff, ListOrdered, Maximize2, Palette, Pencil, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react'
import type { Art, TierItem, TierList, TierRow } from '../../../shared/types.ts'
import { Head, Manage, Share, Start, type Kit } from '../components/Joint.tsx'
import { IconButton, Segmented } from '../components/ui.tsx'
import { searchCharacters } from '../lib/anilist.ts'
import { errorText } from '../lib/api.ts'
import { ART, artsBehind, PIC } from '../lib/drag.ts'
import { openInside } from '../lib/inside.ts'
import { copyItem, offer, openMenu, openMenuAt, shareItem, type Item } from '../lib/menu.ts'
import { FolderSelect, usePool, type PoolFolder } from '../lib/pool.tsx'
import { popularShows, searchShows, type Show } from '../lib/releases.ts'
import { useThumb } from '../lib/thumb.ts'
import { useSession } from '../state/session.ts'
import { addItems, dropItem, moveItem, sameAs, tiers, type NewItem } from '../state/tiers.ts'
import { openArt, toast } from '../state/ui.ts'
import type { BlockProps } from './registry.ts'
import './tiers.css'

const kit: Kit<TierList> = { noun: 'tier list', path: 'tiers', example: 'Best openings, favourite characters…', icon: ListOrdered, detail: t => `${t.items.length}`, create: tiers.create, join: tiers.join, outgoing: tier => ({ tier }) }
const PICS: Record<string, number> = { s: 52, m: 72, l: 104 }
const HUES: [string, number][] = [['Red', 15], ['Orange', 45], ['Yellow', 85], ['Green', 150], ['Blue', 230], ['Violet', 300], ['Pink', 345]]
const fromArt = (a: Art): NewItem => ({ title: a.title || 'Untitled', sub: a.artist, src: a.thumb, link: a.url, art: a, ...(a.explicit !== false && { explicit: true }) })

export function View({ config, setConfig }: BlockProps) {
  const it = tiers.use(s => s.all[config.id]), all = tiers.use(s => s.all), loaded = tiers.use(s => s.loaded)
  useEffect(tiers.need, [])
  if (!loaded) return null
  if (it) return <Table key={it.id} it={it} size={PICS[config.size] ?? PICS.m} />
  return <div className="scroll pad"><Start kit={kit} mine={all} gone={!!config.id} onPick={id => setConfig({ id })} /></div>
}

interface Aim { row: string | null; before: string | null }
/** What's below the pointer: which row, and what comes after it there. */
function aimAt(x: number, y: number, root: Element, but?: string): Aim | null {
  const row = root.ownerDocument.elementFromPoint(x, y)?.closest<HTMLElement>('[data-row]')
  if (!row || !root.contains(row)) return null
  const next = [...row.querySelectorAll<HTMLElement>('[data-item]')].filter(e => e.dataset.item !== but).find(e => { const r = e.getBoundingClientRect(); return y < r.top || (y < r.bottom && x < r.left + r.width / 2) })
  return { row: row.dataset.row || null, before: next?.dataset.item ?? null }
}
/** Files can only be moved with a mouse. This also works with a finger, once it's held for a moment. */
function useCarry(it: TierList, root: React.RefObject<HTMLDivElement | null>) {
  const [held, setHeld] = useState<{ item: TierItem; w: number } | null>(null), [aim, setAim] = useState<Aim | null>(null), ghost = useRef<HTMLDivElement>(null), stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])
  function grab(e: PointerEvent, item: TierItem) {
    if (e.button || !e.isPrimary) return
    const { pointerId: id, clientX: x0, clientY: y0, pointerType } = e, el = e.currentTarget as HTMLElement, touch = pointerType !== 'mouse'
    let on = false, now: Aim | null = null, x = x0, y = y0
    const place = () => { if (ghost.current) ghost.current.style.transform = `translate(${x}px,${y}px)` }
    const begin = () => { on = true; setHeld({ item, w: el.getBoundingClientRect().width }); requestAnimationFrame(place); if (touch) navigator.vibrate?.(8) }
    const timer = touch ? setTimeout(begin, 260) : 0
    const move = (m: globalThis.PointerEvent) => {
      if (m.pointerId !== id) return
      x = m.clientX; y = m.clientY
      if (!on) { if (Math.hypot(x - x0, y - y0) < 6) return; if (touch) return end(); begin() }
      place()
      const next = aimAt(x, y, root.current!, item.id)
      if (next?.row !== now?.row || next?.before !== now?.before || !next !== !now) setAim(now = next)
      // The rows go along when it's carried to their edge.
      const box = root.current!.querySelector('.tier-rows')!, r = box.getBoundingClientRect()
      if (y < r.top + 30) box.scrollTop -= 12; else if (y > r.bottom - 30 && y < r.bottom + 10) box.scrollTop += 12
    }
    const quiet = (c: Event) => { c.preventDefault(); c.stopImmediatePropagation() }, still = (t: Event) => { if (on) t.preventDefault() }
    const up = (u: globalThis.PointerEvent) => {
      if (u.pointerId !== id) return
      if (on) { addEventListener('click', quiet, true); setTimeout(() => removeEventListener('click', quiet, true)); if (now && u.type === 'pointerup') moveItem(it.id, item.id, now.row, now.before) }
      end()
    }
    const key = (k: KeyboardEvent) => { if (k.key === 'Escape' && on) { quiet(k); now = null; end() } }
    function end() {
      clearTimeout(timer); setHeld(null); setAim(null); stop.current = null
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); removeEventListener('touchmove', still); removeEventListener('keydown', key, true)
    }
    stop.current?.(); stop.current = end
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('touchmove', still, { passive: false }); addEventListener('keydown', key, true)
  }
  return { held, aim, setAim, grab, ghost }
}

function Table({ it, size }: { it: TierList; size: number }) {
  const [share, setShare] = useState(false), [adding, setAdding] = useState(false), [naming, setNaming] = useState<string | null>(null), root = useRef<HTMLDivElement>(null), { held, aim, setAim, grab, ghost } = useCarry(it, root)
  const loose = it.items.filter(i => !i.row), saveRows = (rows: TierRow[]) => void tiers.call('PUT', `${it.id}/rows`, { rows })
  const change = (id: string, p: Partial<TierRow>) => saveRows(it.rows.map(r => (r.id === id ? { ...r, ...p } : r)))
  function rowMenu(r: TierRow): Item[] {
    const at = it.rows.indexOf(r), swap = (to: number) => { const rows = [...it.rows]; rows.splice(at, 1); rows.splice(to, 0, r); saveRows(rows) }
    return [{ label: 'Rename', icon: Pencil, run: () => setNaming(r.id) }, { label: 'Colour', icon: Palette, more: HUES.map(([label, hue]) => ({ label, run: () => change(r.id, { hue }) })) },
      ...(at ? [{ label: 'Move up', icon: ArrowUp, run: () => swap(at - 1) }] : []), ...(at < it.rows.length - 1 ? [{ label: 'Move down', icon: ArrowDown, run: () => swap(at + 1) }] : []),
      ...(it.rows.length < 12 ? [{ label: 'Add a row below', icon: Plus, run: () => { const id = Math.random().toString(36).slice(2, 10), rows = [...it.rows]; rows.splice(at + 1, 0, { id, name: 'New', hue: r.hue }); saveRows(rows); setNaming(id) } }] : []),
      ...(it.rows.length > 1 ? [{ label: 'Remove row', icon: Trash2, danger: true, run: () => saveRows(it.rows.filter(x => x !== r)) }] : [])]
  }
  const itemMenu = (i: TierItem): Item[] => [
    { label: 'Move to', icon: ListOrdered, more: [...it.rows.filter(r => r.id !== i.row).map(r => ({ label: r.name, run: () => moveItem(it.id, i.id, r.id) })), ...(i.row ? [{ label: 'Unsorted', run: () => moveItem(it.id, i.id, null) }] : [])] },
    i.art ? { label: 'Open with tags', icon: Maximize2, run: () => openArt([i.art!], 0) } : { label: 'Open on AniList', icon: ExternalLink, run: () => openInside(i.link) },
    { label: 'Take off the list', icon: Trash2, run: () => dropItem(it.id, i) }]
  const over = (e: DragEvent) => { if (![ART, PIC].some(t => e.dataTransfer.types.includes(t))) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; const a = aimAt(e.clientX, e.clientY, root.current!) ?? { row: null, before: null }; if (a.row !== aim?.row || a.before !== aim?.before || !aim) setAim(a) }
  function drop(e: DragEvent) {
    const to = aim ?? { row: null, before: null }, arts = artsBehind(e.dataTransfer)
    setAim(null)
    if (!arts.length && !e.dataTransfer.types.includes(PIC)) return
    e.preventDefault(); e.stopPropagation()
    if (!arts.length) return toast('Tier lists take artworks from Danbooru, Gelbooru, Pixiv and Pinterest, and characters and shows from “Add”.')
    void addItems(it.id, arts.map(fromArt), to.row, to.before)
  }
  const tile = (i: TierItem) => <Tile key={i.id} it={it} i={i} away={held?.item.id === i.id} mark={!!aim && aim.before === i.id && held?.item.id !== i.id} onGrab={e => grab(e, i)} menu={() => itemMenu(i)} />
  const end = (row: string | null) => aim?.row === row && !aim.before && <i className="mark" />
  return (
    <div className="joint tiers" ref={root} style={{ '--pic': `${size}px` } as CSSProperties} onDragOver={over} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setAim(null) }} onDrop={drop} onContextMenu={e => offer(e, [shareItem({ attachment: { tier: it.id } }), copyItem('Copy code', it.code)])}>
      <Head kit={kit} it={it} share={share} onShare={setShare}><button type="button" className={`btn ghost ${adding ? 'on' : ''}`} aria-expanded={adding} onClick={() => setAdding(!adding)}><Plus size={16} />Add</button></Head>
      {share && <Share kit={kit} it={it} />}
      {adding && <Add it={it} onDone={() => setAdding(false)} />}
      <div className="tier-rows">
        {it.rows.map(r => (
          <section key={r.id} className={aim && aim.row === r.id ? 'aimed' : ''} style={{ '--hue': r.hue } as CSSProperties} data-row={r.id}>
            {naming === r.id ? <input className="tier-name" autoFocus defaultValue={r.name} maxLength={20} aria-label="Name of the row" onFocus={e => e.target.select()} onBlur={e => { setNaming(null); const name = e.target.value.trim(); if (name && name !== r.name) change(r.id, { name }) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = r.name; e.currentTarget.blur() } }} />
              : <button type="button" className={`tier-name ${r.name.length > 3 ? 'long' : ''}`} title="Rename, recolour or move this row" onDoubleClick={() => setNaming(r.id)} onClick={e => openMenu(e.currentTarget, rowMenu(r))} onContextMenu={e => offer(e, rowMenu(r))}>{r.name}</button>}
            <div className="tier-items">{it.items.filter(i => i.row === r.id).map(tile)}{end(r.id)}</div>
          </section>))}
      </div>
      <div className={`tier-pool ${aim && !aim.row ? 'aimed' : ''}`} data-row="">
        <header><b>Unsorted</b><small>{loose.length || ''}</small>{it.items.some(i => i.row) && <button type="button" className="btn ghost" onClick={e => openMenu(e.currentTarget, [{ label: 'Yes, put everything back here', icon: RotateCcw, danger: true, run: () => tiers.call('POST', `${it.id}/reset`) }])}><RotateCcw size={14} />Start over</button>}</header>
        <div className="tier-items">{loose.map(tile)}{end(null)}{!loose.length && !aim && <p className="dim">{it.items.length ? 'Everything has its place.' : 'Drag artworks here from any block, or press “Add” for characters, shows and your collection.'}</p>}</div>
      </div>
      {held && createPortal(<div className="tier-ghost" ref={ghost} style={{ width: held.w, '--ratio': ratioOf(held.item) } as CSSProperties}><Face i={held.item} /></div>, document.body)}
    </div>
  )
}
const ratioOf = (i: TierItem) => (i.art ? 1 : 0.75)
function Tile({ it, i, away, mark, onGrab, menu }: { it: TierList; i: TierItem; away: boolean; mark: boolean; onGrab: (e: PointerEvent) => void; menu: () => Item[] }) {
  const mine = useSession(s => s.me!), veiled = !!i.explicit && !mine.explicit && i.by !== mine.id
  return (
    <button type="button" className={`tier-item ${away ? 'away' : ''} ${mark ? 'marked' : ''}`} data-item={i.id} style={{ '--ratio': ratioOf(i) } as CSSProperties} aria-label={`${i.title}${i.sub ? `, ${i.sub}` : ''}`} title={`${i.title}${i.sub ? `\n${i.sub}` : ''}\nDrag it, or press 1 to ${it.rows.length} to pick a row`} draggable={false}
      onPointerDown={onGrab} onDragStart={e => e.preventDefault()} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); openMenuAt(r.x, r.bottom + 5, menu()) }} onContextMenu={e => offer(e, menu())}
      onKeyDown={e => { const r = it.rows[+e.key - 1]; if (/^[0-9]$/.test(e.key) && (r || e.key === '0')) { e.preventDefault(); moveItem(it.id, i.id, r?.id ?? null) } }}>
      <Face i={i} veiled={veiled} /></button>)
}
function Face({ i, veiled }: { i: TierItem; veiled?: boolean }) {
  const { ref, src, failed, onError } = useThumb(i.src, 150)
  return <>{failed ? <span className="tier-text">{i.title}</span> : <img ref={ref} className={veiled ? 'veiled' : ''} src={src} alt="" decoding="async" draggable={false} referrerPolicy="no-referrer" onError={onError} />}{veiled && <EyeOff size={16} />}{!i.art && !failed && <small>{i.title}</small>}</>
}

type From = 'characters' | 'shows' | 'saved'
function Add({ it, onDone }: { it: TierList; onDone: () => void }) {
  const [from, setFrom] = useState<From>('characters'), [q, setQ] = useState(''), [found, setFound] = useState<NewItem[] | null>(null), [error, setError] = useState(''), [folder, setFolder] = useState<PoolFolder>('all'), pool = usePool(folder, from === 'saved', true), had = new Set(it.items.map(sameAs))
  useEffect(() => {
    if (from === 'saved') return
    let on = true
    setError('')
    const t = setTimeout(() => {
      const job: Promise<NewItem[]> = from === 'shows' ? (q.trim() ? searchShows(q.trim()) : popularShows()).then((l: Show[]) => l.filter(s => s.cover).map(s => ({ title: s.title, src: s.cover, link: `https://anilist.co/anime/${s.id}` })))
        : q.trim() ? searchCharacters(q.trim()).then(l => l.map(c => ({ title: c.name, sub: c.series, src: c.image, link: `https://anilist.co/character/${c.id}` }))) : Promise.resolve([])
      job.then(l => { if (on) setFound(l) }, e => { if (on) { setFound([]); setError(errorText(e)) } })
    }, q.trim() ? 400 : 0)
    return () => { on = false; clearTimeout(t) }
  }, [from, q])
  const list = from === 'saved' ? pool?.slice(0, 200).map(fromArt) ?? null : found, word = q.trim().toLowerCase(), shown = from === 'saved' && word ? list?.filter(n => `${n.title} ${n.sub} ${n.art?.tags.join(' ')}`.toLowerCase().includes(word)) : list
  const toggle = (n: NewItem) => { const i = it.items.find(i => sameAs(i) === sameAs(n)); if (i) dropItem(it.id, i); else void addItems(it.id, [n]) }
  return (
    <div className="tier-add">
      <div className="row"><Segmented<From> label={`Add from ${it.id}`} value={from} onChange={f => { setFrom(f); setFound(null) }} options={[['characters', 'Characters'], ['shows', 'Shows'], ['saved', 'Collection']]} /><IconButton label="Done" onClick={onDone}><X size={17} /></IconButton></div>
      <div className="row">{from === 'saved' && <FolderSelect value={folder} onChange={setFolder} />}<span className="tier-find"><Search size={15} /><input autoFocus value={q} placeholder={from === 'characters' ? 'Name of a character' : from === 'shows' ? 'Name of an anime' : 'Title, artist or tag'} aria-label="Search" onChange={e => setQ(e.target.value)} /></span>
        {from === 'saved' && !!shown?.length && <button type="button" className="btn" onClick={() => void addItems(it.id, shown.filter(n => !had.has(sameAs(n))))}>Add all</button>}</div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="tier-found">{shown?.map(n => <button key={sameAs(n)} type="button" aria-pressed={had.has(sameAs(n))} title={`${n.title}${n.sub ? `\n${n.sub}` : ''}`} onClick={() => toggle(n)}><Pic n={n} /><small>{n.title}</small></button>)}
        {shown && !shown.length && !error && <p className="dim">{from === 'characters' && !word ? 'Type a name to find someone.' : from === 'saved' && !word ? 'This folder is empty.' : 'Nothing found.'}</p>}</div>
    </div>
  )
}
function Pic({ n }: { n: NewItem }) { const { ref, src, failed, onError } = useThumb(n.src, 150); return failed ? <span className="tier-text">?</span> : <img ref={ref} src={src} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" onError={onError} /> }

export function Settings({ block, config, setConfig }: BlockProps) {
  const all = tiers.use(s => s.all)
  return <>
    {all[config.id] && <div className="field"><span className="label">Picture size</span><Segmented label={`Picture size ${block.id}`} value={config.size ?? 'm'} onChange={size => setConfig({ size })} options={[['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]} /></div>}
    <Manage kit={kit} mine={all} id={config.id} onPick={id => setConfig({ id })} />
  </>
}
