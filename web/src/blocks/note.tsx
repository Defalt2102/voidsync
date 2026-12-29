/** A note: headings, lists, checkboxes, links and pictures, written right where they're shown. On a shared board, together. */
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import { Bold, Code, Download, Heading, ImagePlus, Images, Italic, Link2, List, ListChecks, ListOrdered, Maximize2, Quote, Strikethrough, Trash2, Unlink } from 'lucide-react'
import type { Gallery } from '../../../shared/types.ts'
import { IconButton, Toggle } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { ART, dragPic, PIC } from '../lib/drag.ts'
import { offer, openMenu } from '../lib/menu.ts'
import { write, type Kind } from '../lib/note.ts'
import { sourcesIn, type Source } from '../lib/pictures.ts'
import { imageUrl } from '../lib/remoteImage.ts'
import { canCopyPictures, copyPicture, keepFile } from '../lib/save.ts'
import { GRID, isStacked, useBoard } from '../state/board.ts'
import { deskId } from '../state/desks.ts'
import { addPictures, bindGallery, galleries, galleryOf, newPicId, useComing } from '../state/galleries.ts'
import { settle } from '../state/groups.ts'
import { useSession } from '../state/session.ts'
import { toast, useUI } from '../state/ui.ts'
import { Editor, type Shown, type Style } from './note/Editor.ts'
import { useNoteSync } from './note/sync.ts'
import { useOver } from '../lib/over.ts'
import type { BlockProps } from './registry.ts'
import './note.css'

/** Whether a drop or paste is a picture, not just words or an address. */
function pictures(data: DataTransfer): Source[] {
  if (data.files.length || data.types.includes(ART) || data.types.includes(PIC)) return sourcesIn(data)
  const text = data.getData('text/plain').trim(), html = data.getData('text/html')
  return /<img\b/i.test(html) && !new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim() || /^https:\/\/\S+\.(jpe?g|png|gif|webp|avif)$/i.test(text) ? sourcesIn(data) : []
}

/** From here on it scrolls. */
const TALLEST = 1200

export function View({ block, config, setConfig }: BlockProps) {
  const desk = deskId(block.board), all = galleries.use(s => s.all), loaded = galleries.use(s => s.loaded), from = Number(config.id) || null, it = galleryOf(all, block.id, desk), me = useSession(s => s.me!)
  const page = useRef<HTMLDivElement>(null), editor = useRef<Editor | null>(null), [style, setStyle] = useState<Style | null>(null), [linking, setLinking] = useState<string | null>(null), { over, set: setOver, left } = useOver(), [bare, setBare] = useState<string[]>([]), file = useRef<HTMLInputElement>(null)
  const changed = useNoteSync(() => editor.current, block.id, desk, String(config.text ?? ''), Number(config.rev) || 0, text => setConfig({ text }))
  const say = useRef(changed)
  say.current = changed
  /** Makes the block taller once the text doesn't fit, as far as there's room below. Locked, pinned and focused ones keep their size. */
  const grow = useRef((_tries?: number) => {})
  grow.current = (tries = 5) => {
    const el = page.current, { blocks, focus } = useBoard.getState(), b = blocks[block.id]
    if (config.still || !el || !b || focus || b.config.lock || b.config.pin || isStacked()) return
    // The last step isn't drawn yet, so measuring now would add it twice.
    if (Math.abs((el.closest<HTMLElement>('.block')?.offsetHeight ?? b.h) - b.h) > 1) return void (tries && requestAnimationFrame(() => grow.current(tries - 1)))
    const more = el.scrollHeight - el.clientHeight
    if (more < 1) return
    const below = Object.values(blocks).filter(o => o.id !== b.id && o.id !== b.group && !o.config.pin && o.y >= b.y + b.h - GRID && o.x < b.x + b.w && o.x + o.w > b.x)
    // A few lines at once, so it doesn't move with every one.
    const h = Math.min(b.h + Math.ceil(more / (GRID * 3)) * GRID * 3, Math.max(TALLEST, b.h), ...below.map(o => o.y - GRID - b.y))
    if (h > b.h) settle(b.id, { h })
  }

  /* Pictures lie in a gallery of the note's own, as in the gallery block. */
  const wants = !!from || /\(pic:/.test(String(config.text ?? '')), [asked, setAsked] = useState('')
  useEffect(() => { if (wants) galleries.need() }, [wants])
  useEffect(() => { const place = `${block.id}/${desk}/${from}`; if (loaded && !it && from && asked !== place) { setAsked(place); bindGallery(block.id, desk, from).catch(e => { if (e.status !== 404) toast(errorText(e)) }) } }, [loaded, !it, from, desk, asked])
  useEffect(() => { if (it && it.id !== from) setConfig({ id: it.id }) }, [it?.id, from])
  const coming = useComing(s => (it ? s[it.id] : undefined))
  const pic = useCallback((id: string): Shown => {
    const c = coming?.find(c => c.id === id), p = it?.pics.find(p => p.id === id)
    if (c) return { src: c.preview || undefined, note: c.part ? `${Math.round(c.part * 100)} %` : 'Getting it…', ratio: c.preview ? c.w / c.h : undefined }
    if (!p) return { note: loaded ? 'This picture isn’t there anymore' : '' }
    return { src: imageUrl(p.src), title: p.title, ratio: p.w / p.h, covered: !!p.explicit && !me.explicit && p.by !== me.id && !bare.includes(id), ...(p.explicit && !me.explicit && p.by !== me.id && !bare.includes(id) && { note: 'Explicit. Click to see it' }) }
  }, [it, coming, loaded, me.explicit, bare])

  useEffect(() => {
    const e = editor.current = new Editor(page.current!)
    e.onText = t => { say.current(t); requestAnimationFrame(() => grow.current()) }; e.onStyle = setStyle; e.onFull = () => toast('This note is full. It holds 40,000 characters.')
    e.setText(String(config.text ?? ''))
    return () => { e.close(); editor.current = null }
  }, [])
  useEffect(() => { const e = editor.current!; e.pic = pic; e.showPics() }, [pic])

  async function add(found: Source[]) {
    if (!found.length) return
    const list = found.slice(0, 30), ids = list.map(newPicId), e = editor.current!
    e.write(write([...ids.map(id => ({ k: 'pic' as const, in: 0, runs: [], pic: id }))]))
    try {
      const g = it?.id ?? await bindGallery(block.id, desk, from)
      await addPictures(g, list, undefined, undefined, ids)
      // Those that didn't make it leave no hole.
      const there: Gallery | undefined = galleries.use.getState().all[g]
      for (const id of ids) if (there && !there.pics.some(p => p.id === id)) editor.current?.drop(id)
    } catch (err) { toast(errorText(err)); for (const id of ids) editor.current?.drop(id) }
  }
  useEffect(() => { editor.current!.onPaste = e => { const found = e.clipboardData ? pictures(e.clipboardData) : []; if (!found.length) return false; void add(found); return true } })
  function drop(e: DragEvent) {
    setOver(false)
    const found = pictures(e.dataTransfer), text = e.dataTransfer.getData('text/uri-list').split('\n').find(l => /^https?:/.test(l)) ?? e.dataTransfer.getData('text/plain')
    if (!found.length && !text) return
    e.preventDefault(); e.stopPropagation()
    editor.current!.aim(e.clientY)
    if (found.length) void add(found); else editor.current!.write(text)
  }
  const idAt = (e: MouseEvent) => (e.target as Element).closest<HTMLElement>('[data-pic]')?.dataset.pic
  const view = (id: string) => { const p = it?.pics.find(p => p.id === id); if (p) useUI.setState({ viewer: { kind: 'image', src: imageUrl(p.src), full: p.art?.full, url: p.link ?? p.src, title: p.title } }) }
  function menu(e: MouseEvent) {
    const id = idAt(e), p = id && it?.pics.find(p => p.id === id), ed = editor.current!
    if (!id) return
    offer(e, [{ label: 'View picture', icon: Maximize2, run: () => view(id) }, { label: 'Size', icon: Images, more: [{ label: 'Small', run: () => ed.resize(id, 's') }, { label: 'Medium', run: () => ed.resize(id, 'm') }, { label: 'Full width', run: () => ed.resize(id, undefined) }] },
      !!p && { label: 'Download picture', icon: Download, run: () => keepFile(p).catch(x => toast(errorText(x))) }, !!p && canCopyPictures() && { label: 'Copy picture', icon: Images, run: () => copyPicture(p.src).then(() => toast('Picture copied.'), x => toast(errorText(x))) }, { label: 'Take out of the note', icon: Trash2, run: () => ed.drop(id) }])
  }
  const E = () => editor.current!, keep = (e: { preventDefault: () => void }) => e.preventDefault()
  const kind = (k: Kind, label: string, Icon: typeof List) => <IconButton label={label} aria-pressed={style?.k === k} onClick={() => E().become(k)}><Icon size={16} /></IconButton>
  const bar = useMemo(() => (linking !== null ? null : <>
    <IconButton label="Heading" aria-pressed={/^h/.test(style?.k ?? '')} onClick={e => openMenu(e.currentTarget, (['h1', 'h2', 'h3'] as const).map((k, i) => ({ label: ['Large heading', 'Heading', 'Small heading'][i], run: () => E().become(k) })), [{ label: 'Plain text', run: () => E().become(style?.k && /^h/.test(style.k) ? style.k : 'p') }])}><Heading size={16} /></IconButton>
    {kind('todo', 'Checkboxes', ListChecks)}{kind('ul', 'List', List)}{kind('ol', 'Numbered list', ListOrdered)}{kind('quote', 'Quote', Quote)}<i />
    <IconButton label="Bold (Ctrl+B)" aria-pressed={!!style?.b} onClick={() => E().mark('b')}><Bold size={16} /></IconButton><IconButton label="Italic (Ctrl+I)" aria-pressed={!!style?.i} onClick={() => E().mark('i')}><Italic size={16} /></IconButton><IconButton label="Crossed out (Ctrl+Shift+X)" className="less" aria-pressed={!!style?.s} onClick={() => E().mark('s')}><Strikethrough size={16} /></IconButton><IconButton label="Code (Ctrl+E)" className="less" aria-pressed={!!style?.c} onClick={() => E().mark('c')}><Code size={16} /></IconButton><i />
    <IconButton label="Link" aria-pressed={!!style?.href} onClick={() => setLinking(style?.href ?? '')}><Link2 size={16} /></IconButton><IconButton label="Picture" onClick={() => file.current!.click()}><ImagePlus size={16} /></IconButton></>), [style, linking])
  return (
    <div className={`notepad ${over ? 'over' : ''}`} onDragOver={e => { if (['Files', ART, PIC, 'text/uri-list', 'text/html', 'text/plain'].some(t => e.dataTransfer.types.includes(t))) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; setOver(e) } }} onDragLeave={left} onDrop={drop}>
      <div ref={page} className="page" contentEditable suppressContentEditableWarning role="textbox" aria-multiline aria-label="Note" spellCheck={false} data-hint="Write anything. Start a line with # for a heading, - for a list, [] for a checkbox."
        onContextMenu={menu} onClick={e => { const id = idAt(e); if (id && pic(id).covered) setBare([...bare, id]) }} onDoubleClick={e => { const id = idAt(e); if (id && !pic(id).covered) view(id) }} onDragStart={e => { const p = it?.pics.find(p => p.id === idAt(e)); if (p) dragPic(e, p) }} />
      <input ref={file} type="file" hidden multiple accept="image/*" onChange={e => { const files = [...e.target.files!]; e.target.value = ''; void add(files.map(file => ({ file }))) }} />
      <div className={`note-bar ${linking !== null ? 'open' : ''}`} role="toolbar" aria-label="Formatting" onMouseDown={e => { if (!(e.target instanceof HTMLInputElement)) keep(e) }}>
        {bar ?? <form onSubmit={e => { e.preventDefault(); const raw = linking!.trim(), url = /^https?:\/\//.test(raw) ? raw : raw && /^[\w-]+(\.[\w-]+)+/.test(raw) ? `https://${raw}` : ''; if (raw && !url) return toast('That’s not an address.'); setLinking(null); E().link(url || undefined) }}>
          <input autoFocus value={linking!} placeholder="Address of the link" aria-label="Address of the link" onChange={e => setLinking(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setLinking(null) } }} /><button className="btn primary">Link</button>{style?.href && <IconButton label="Remove the link" onClick={() => { setLinking(null); E().link(undefined) }}><Unlink size={15} /></IconButton>}</form>}
      </div>
    </div>
  )
}
export function Settings({ block, config, setConfig }: BlockProps) {
  return <>
    <Toggle label="Grow while you type" hint="The note gets taller once the text doesn’t fit, as far as there’s room below it." on={!config.still} onChange={on => setConfig({ still: !on })} />
    {deskId(block.board) && <p className="dim">Everyone on this board can write at the same time.</p>}
    <div className="field"><span className="label">While you type</span><dl className="note-keys">{[['# ', 'Heading, ## and ### for smaller ones'], ['- ', 'List'], ['1. ', 'Numbered list'], ['[] ', 'Checkbox'], ['> ', 'Quote'], ['**bold**', '*italic*, ~~crossed out~~, `code`'], ['Tab', 'Moves a list entry in, Shift+Tab out'], ['Alt+↑↓', 'Moves a line'], ['---', 'A line across']].map(([k, w]) => <div key={k}><dt>{k}</dt><dd>{w}</dd></div>)}</dl></div>
    <p className="dim">Drop or paste pictures anywhere. It’s all kept as Markdown, so copying it into another app works too.</p>
  </>
}
