/** Stickers: the tab in the picker, making them, and the pack behind one that was sent. */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Ellipsis, Pencil, Plus, Sticker as Icon, StickerIcon, Trash2, X } from 'lucide-react'
import type { StickerPack } from '../../../../shared/types.ts'
import { IconButton } from '../../components/ui.tsx'
import { api, errorText } from '../../lib/api.ts'
import { offer, openMenu, type Item } from '../../lib/menu.ts'
import { fetchSource, maybePictures, sourcesIn } from '../../lib/pictures.ts'
import { layer, usePopover, type Spot } from '../../lib/popover.ts'
import { picture } from '../../lib/save.ts'
import { useSession } from '../../state/session.ts'
import { addStickers, dropPack, keepPack, needStickers, newPack, packOf, useStickers } from '../../state/stickers.ts'
import { useOver } from '../../lib/over.ts'
import { toast } from '../../state/ui.ts'
import './stickers.css'

const attempt = (p: Promise<unknown>) => void p.catch(e => toast(errorText(e)))
const src = (id: string) => `/api/files/${id}`

export function StickerTab({ onPick }: { onPick: (id: string) => void }) {
  const { packs, loaded } = useStickers(), me = useSession(s => s.me!.id), [name, setName] = useState<string | null>(null)
  useEffect(() => { void needStickers() }, [])
  const create = () => { const n = name!.trim(); setName(null); if (n) attempt(newPack(n)) }
  return (
    <div className="sticker-packs">
      {packs.map(p => <Pack key={p.id} pack={p} mine={p.by.id === me} onPick={onPick} />)}
      {loaded && !packs.length && name === null && <p className="dim note">Make a pack and drop pictures into it, or click a sticker someone sent you to keep its pack.</p>}
      {name === null ? <button type="button" className="btn" onClick={() => setName('')}><Plus size={15} />New pack</button>
        : <form className="row" onSubmit={e => { e.preventDefault(); create() }}><input autoFocus value={name} maxLength={30} placeholder="Name of the pack" aria-label="Name of the pack" onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setName(null) } }} /><button className="btn primary" disabled={!name.trim()}>Create</button></form>}
    </div>
  )
}
function Pack({ pack, mine, onPick }: { pack: StickerPack; mine: boolean; onPick: (id: string) => void }) {
  const file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), { over, set: setOver, left } = useOver(), [naming, setNaming] = useState<string | null>(null)
  const add = (files: File[]) => { if (!files.length) return; setBusy(true); attempt(addStickers(pack.id, files).finally(() => setBusy(false))) }
  const named = () => { const n = naming?.trim(); setNaming(null); if (n && n !== pack.name) attempt(api('PATCH', `/stickers/packs/${pack.id}`, { name: n })) }
  return (
    <section className={over ? 'over' : ''} aria-label={pack.name}
      onDragOver={e => { if (mine && maybePictures(e.dataTransfer.types)) { e.preventDefault(); e.stopPropagation(); setOver(e) } }} onDragLeave={left}
      onDrop={e => {
        if (!mine) return
        e.preventDefault(); e.stopPropagation(); setOver(false)
        const found = sourcesIn(e.dataTransfer)
        attempt(Promise.all(found.map(async (s, i) => { if ('file' in s) return s.file; const got = await fetchSource(s); if (!('blob' in got)) throw new Error('That website doesn’t hand out its pictures. Save it first.'); return new File([got.blob], s.title || `Sticker ${i + 1}`, { type: got.blob.type }) })).then(add))
      }}>
      <header>{naming === null ? <b>{pack.name}</b> : <input autoFocus value={naming} maxLength={30} aria-label="Name of the pack" onChange={e => setNaming(e.target.value)} onBlur={named} onKeyDown={e => { if (e.key === 'Enter') named(); if (e.key === 'Escape') { e.stopPropagation(); setNaming(null) } }} />}
        {!mine && <small className="dim">by {pack.by.displayName}</small>}
        <IconButton label={`More about ${pack.name}`} onClick={e => openMenu(e.currentTarget, mine ? [{ label: 'Rename', icon: Pencil, run: () => setNaming(pack.name) }, { label: 'Delete pack', icon: Trash2, danger: true, run: () => attempt(api('DELETE', `/stickers/packs/${pack.id}`)) }] : [{ label: 'Remove pack', icon: Trash2, run: () => attempt(dropPack(pack.id)) }])}><Ellipsis size={15} /></IconButton></header>
      <div className="sticker-grid">
        {pack.stickers.map(s => <button key={s.id} type="button" aria-label={`Send ${s.name}`} title={s.name} onClick={() => onPick(s.id)} onContextMenu={e => mine && offer(e, [{ label: 'Take out of the pack', icon: Trash2, danger: true, run: () => attempt(api('DELETE', `/stickers/packs/${pack.id}/files/${s.id}`)) }])}><img src={src(s.id)} alt="" loading="lazy" draggable={false} /></button>)}
        {mine && <button type="button" className="add" aria-label="Add pictures" title="Add pictures" disabled={busy} onClick={() => file.current!.click()}>{busy ? <progress /> : <Plus size={20} />}</button>}
      </div>
      <input ref={file} type="file" hidden multiple accept="image/*" onChange={e => { const files = [...e.target.files!]; e.target.value = ''; add(files) }} />
    </section>
  )
}

/** For the right-click menu of a picture: into one of one's own packs, or a new one. */
export function stickerItem(url: string, title: string): Item {
  void needStickers()
  const me = useSession.getState().me!.id, own = useStickers.getState().packs.filter(p => p.by.id === me)
  const into = (pack: () => Promise<number>, name: string) => attempt((async () => { const b = await picture(url), id = await pack(); if (await addStickers(id, [new File([b], title || 'Sticker', { type: b.type })])) toast(`It’s a sticker now, in “${name}”.`) })())
  return { label: 'Make a sticker', icon: StickerIcon, more: [...own.map(p => ({ label: p.name, icon: Icon, run: () => into(async () => p.id, p.name) })), { label: 'New pack', icon: Plus, run: () => into(() => newPack('My stickers'), 'My stickers') }] }
}

/** A sticker in a message. A click shows the pack it's from. */
export function Sent({ a }: { a: { src: string; w: number; h: number; title: string } }) {
  const [at, setAt] = useState<Spot | null>(null), [gone, setGone] = useState(false), s = Math.min(1, 160 / Math.max(a.w, a.h))
  if (gone) return <p className="dim">This sticker isn’t available anymore.</p>
  return <>
    <button type="button" className="sticker" aria-label={`Sticker: ${a.title}. Show its pack`} title={a.title} style={{ width: a.w * s, height: a.h * s }} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setAt(at ? null : { x: r.right + 8, y: r.top, by: e.currentTarget }) }}><img src={a.src} alt={a.title} draggable={false} onError={() => setGone(true)} /></button>
    {at && createPortal(<Peek id={a.src.split('/').at(-1)!} at={at} onClose={() => setAt(null)} />, layer())}</>
}
function Peek({ id, at, onClose }: { id: string; at: Spot; onClose: () => void }) {
  const [pack, setPack] = useState<StickerPack | null>(null), [gone, setGone] = useState(''), el = usePopover(at, onClose, `${!!pack}${gone}`), me = useSession(s => s.me!.id), has = useStickers(s => s.packs.some(p => p.id === pack?.id))
  useEffect(() => { void needStickers(); packOf(id).then(setPack, e => setGone(errorText(e))) }, [id])
  return (
    <div ref={el} className="card pack-peek" role="dialog" aria-label="Sticker pack" popover="manual" tabIndex={-1} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') onClose() }}>
      {gone && <p className="dim">{gone}</p>}
      {pack && <><header><span><b>{pack.name}</b><small className="dim">{pack.stickers.length} sticker{pack.stickers.length === 1 ? '' : 's'} by {pack.by.displayName}</small></span><IconButton label="Close" onClick={onClose}><X size={16} /></IconButton></header>
        <div className="sticker-grid">{pack.stickers.slice(0, 24).map(s => <span key={s.id}><img src={src(s.id)} alt={s.name} loading="lazy" /></span>)}</div>
        {pack.by.id !== me && (has ? <button type="button" className="btn" onClick={() => attempt(dropPack(pack.id))}>Remove pack</button> : <button type="button" className="btn primary" onClick={() => attempt(keepPack(id).then(() => toast(`${pack.name} is with your stickers now.`)))}>Keep this pack</button>)}</>}
    </div>
  )
}
