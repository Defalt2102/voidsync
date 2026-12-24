/** Character sheet: one character of your own, with a portrait, facts, colours, a story and reference pictures. Everything is written right where it's shown. */
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Copy, EyeOff, ImagePlus, Pencil, Pipette, Plus, Trash2, UserRound, X } from 'lucide-react'
import type { Gallery, Pic } from '../../../shared/types.ts'
import { IconButton } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { fromHex, inkOn, shades, toHex } from '../lib/colour.ts'
import { dragPic } from '../lib/drag.ts'
import { lifted, useIntake } from '../lib/intake.ts'
import { copyItem, offer } from '../lib/menu.ts'
import type { Source } from '../lib/pictures.ts'
import { imageUrl } from '../lib/remoteImage.ts'
import { copyText, picture } from '../lib/save.ts'
import { deskId } from '../state/desks.ts'
import { addPictures, bindGallery, galleries, galleryOf, newPicId, removePic, useComing } from '../state/galleries.ts'
import { useSession } from '../state/session.ts'
import { toast, useUI } from '../state/ui.ts'
import type { BlockProps } from './registry.ts'
import './character.css'

interface Tone { hex: string; name: string }
type Fact = [string, string]
const IDEAS = ['Age', 'Pronouns', 'Species', 'Height', 'Birthday', 'Home', 'Likes', 'Dislikes'], MOST_FACTS = 16, MOST_TONES = 12
const attempt = (p: Promise<unknown>) => void p.catch(e => toast(errorText(e)))

/** A field that looks like plain text. Others' changes come in while nobody types here. */
function Words({ value, label, hint, max, lines, className, onSave }: { value: string; label: string; hint: string; max: number; lines?: boolean; className?: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null), timer = useRef(0), latest = useRef<string | null>(null), save = useRef(onSave), area = useRef<HTMLTextAreaElement>(null)
  save.current = onSave
  const flush = () => { clearTimeout(timer.current); if (latest.current !== null) { save.current(latest.current); latest.current = null } }
  useEffect(() => flush, [])
  useEffect(() => { const a = area.current; if (a && !CSS.supports('field-sizing', 'content')) { a.style.height = 'auto'; a.style.height = `${a.scrollHeight}px` } }, [draft, value])
  const type = (v: string) => { setDraft(v); latest.current = v; clearTimeout(timer.current); timer.current = window.setTimeout(flush, 500) }
  const shared = { className: `words ${className ?? ''}`, value: draft ?? value, maxLength: max, placeholder: hint, 'aria-label': label, spellCheck: false, onBlur: () => { flush(); setDraft(null) } }
  return lines ? <textarea ref={area} rows={2} {...shared} onChange={e => type(e.target.value)} /> : <input {...shared} onChange={e => type(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}

/** The colours of a picture, from a small copy. */
async function tonesOf(src: string): Promise<string[]> {
  const img = await createImageBitmap(await picture(src)), f = Math.min(1, 150 / Math.max(img.width, img.height)), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.width * f)); c.height = Math.max(1, Math.round(img.height * f))
  const g = c.getContext('2d')!
  g.drawImage(img, 0, 0, c.width, c.height); img.close()
  return shades(g.getImageData(0, 0, c.width, c.height).data).map(s => s.hex)
}

export function View({ block, config, setConfig }: BlockProps) {
  const desk = deskId(block.board), all = galleries.use(s => s.all), loaded = galleries.use(s => s.loaded), from = Number(config.id) || null, it = galleryOf(all, block.id, desk), me = useSession(s => s.me!)
  const [asked, setAsked] = useState(''), [bare, setBare] = useState<string[]>([]), file = useRef<HTMLInputElement>(null), asFace = useRef(false), dye = useRef<HTMLInputElement>(null)
  useEffect(() => { if (from) galleries.need() }, [from])
  useEffect(() => { const place = `${block.id}/${desk}/${from}`; if (loaded && !it && from && asked !== place) { setAsked(place); bindGallery(block.id, desk, from).catch(e => { if (e.status !== 404) toast(errorText(e)) }) } }, [loaded, !it, from, desk, asked])
  useEffect(() => { if (it && it.id !== from) setConfig({ id: it.id }) }, [it?.id, from])

  const facts: Fact[] = Array.isArray(config.facts) ? config.facts : [], tones: Tone[] = Array.isArray(config.tones) ? config.tones : []
  const pics = it?.pics ?? [], face = pics.find(p => p.id === config.face) ?? pics[0], others = pics.filter(p => p !== face), coming = useComing(s => (it ? s[it.id] : undefined)) ?? []
  const veiled = (p: Pic) => !!p.explicit && !me.explicit && p.by !== me.id && !bare.includes(p.id)
  async function add(found: Source[], front = false) {
    if (!found.length) return
    const list = found.slice(0, 40), ids = list.map(newPicId), first = front || !face
    try {
      const g = it?.id ?? await bindGallery(block.id, desk, from)
      await addPictures(g, list, undefined, undefined, ids)
      const there: Gallery | undefined = galleries.use.getState().all[g], got = ids.find(id => there?.pics.some(p => p.id === id))
      if (first && got) setConfig({ face: got })
    } catch (e) { toast(errorText(e)) }
  }
  const { over, on } = useIntake(f => void add(f), it?.id)
  const choose = (front: boolean) => { asFace.current = front; file.current!.click() }
  const see = (p: Pic) => (veiled(p) ? setBare([...bare, p.id]) : useUI.setState({ viewer: { kind: 'image', src: imageUrl(p.src), url: p.link ?? p.src, title: p.title || String(config.name ?? '') } }))
  const setFact = (i: number, f: Fact | null) => setConfig({ facts: f ? facts.map((x, k) => (k === i ? f : x)) : facts.filter((_, k) => k !== i) })
  const addTones = (list: string[]) => setConfig({ tones: [...tones, ...list.filter(h => !tones.some(t => t.hex === h)).map(hex => ({ hex, name: '' }))].slice(0, MOST_TONES) })
  const left = IDEAS.filter(i => !facts.some(f => f[0].toLowerCase() === i.toLowerCase()))
  const menu = (e: React.MouseEvent, p: Pic) => offer(e, [p !== face && { label: 'Use as portrait', icon: UserRound, run: () => setConfig({ face: p.id }) }, { label: 'Take its colours', icon: Pipette, run: () => attempt(tonesOf(p.src).then(addTones)) }], [{ label: 'Remove picture', icon: Trash2, danger: true, run: () => removePic(it!.id, p) }])
  const shot = (p: Pic, big: boolean) => <button key={p.id} type="button" className={big ? 'face' : 'ref'} draggable title={p.title || undefined} aria-label={veiled(p) ? 'Explicit picture. Click to see it' : p.title || (big ? 'Portrait' : 'Reference')} onClick={() => see(p)} onContextMenu={e => menu(e, p)}
    onDragStart={e => { lifted.now = { gallery: it!.id, id: p.id }; dragPic(e, p) }} onDragEnd={() => { lifted.now = null }}><img className={veiled(p) ? 'veiled' : ''} src={imageUrl(big ? p.src : p.thumb ?? p.src)} alt="" loading="lazy" draggable={false} />{veiled(p) && <EyeOff size={18} />}</button>
  return (
    <div className={`character ${over ? 'over' : ''}`} {...on} style={tones[0] ? { '--tone': tones[0].hex } as CSSProperties : undefined}>
      <input ref={file} type="file" hidden multiple accept="image/*" onChange={e => { const f = [...e.target.files!]; e.target.value = ''; void add(f.map(file => ({ file })), asFace.current) }} />
      <header>
        <div className="portrait">{face ? <>{shot(face, true)}<IconButton label="Another portrait" onClick={() => choose(true)}><ImagePlus size={15} /></IconButton></> : <button type="button" className="face empty" onClick={() => choose(true)}><UserRound size={34} /><small>{coming.length ? 'Getting it…' : 'Add a portrait'}</small></button>}</div>
        <div className="who">
          <Words className="name" label="Name" hint="Name" max={60} value={String(config.name ?? '')} onSave={name => setConfig({ name })} />
          <Words className="tagline" label="In one line" hint="In one line, who are they?" max={140} value={String(config.tagline ?? '')} onSave={tagline => setConfig({ tagline })} />
          <dl>{facts.map(([label, value], i) => <div key={i}><dt><Words label="What it’s about" hint="What" max={24} value={label} onSave={v => setFact(i, [v, facts[i]?.[1] ?? value])} /></dt><dd><Words label={label || 'Value'} hint="…" max={120} value={value} onSave={v => setFact(i, [facts[i]?.[0] ?? label, v])} /></dd><IconButton label={`Remove ${label || 'this'}`} onClick={() => setFact(i, null)}><X size={13} /></IconButton></div>)}</dl>
          {facts.length < MOST_FACTS && <div className="ideas">{left.slice(0, facts.length ? 2 : 5).map(i => <button key={i} type="button" onClick={() => setConfig({ facts: [...facts, [i, '']] })}><Plus size={11} />{i}</button>)}<button type="button" onClick={() => setConfig({ facts: [...facts, ['', '']] })}><Plus size={11} />Own</button></div>}
        </div>
      </header>
      <section aria-label="Colours"><h4>Colours</h4>
        <ul className="tones">{tones.map((t, i) => <li key={t.hex}><button type="button" style={{ background: t.hex, color: inkOn(t.hex) }} title={`Copy ${t.hex.toUpperCase()}`} aria-label={`Copy ${t.name || t.hex}`} onClick={() => attempt(copyText(t.hex.toUpperCase()).then(() => toast(`${t.hex.toUpperCase()} copied.`)))}
          onContextMenu={e => offer(e, [copyItem(`Copy ${t.hex.toUpperCase()}`, t.hex.toUpperCase()), { label: 'Copy all', icon: Copy, run: () => attempt(copyText(tones.map(x => `${x.name ? `${x.name}: ` : ''}${x.hex.toUpperCase()}`).join('\n')).then(() => toast('Colours copied.'))) }], [{ label: 'Remove', icon: Trash2, danger: true, run: () => setConfig({ tones: tones.filter((_, k) => k !== i) }) }])}>{t.hex.toUpperCase()}</button><Words label={`What ${t.hex} is for`} hint="Hair, eyes…" max={24} value={t.name} onSave={name => setConfig({ tones: tones.map((x, k) => (k === i ? { ...x, name } : x)) })} /></li>)}</ul>
        {tones.length < MOST_TONES && <div className="ideas"><button type="button" onClick={() => dye.current!.click()}><Plus size={11} />Colour</button>{face && <button type="button" onClick={() => attempt(tonesOf(face.src).then(addTones))}><Pipette size={11} />From the portrait</button>}
          <input ref={dye} type="color" tabIndex={-1} aria-hidden defaultValue={tones[0]?.hex ?? '#a06cff'} /></div>}
        <Dye input={dye} onPick={hex => addTones([toHex(fromHex(hex))])} />
      </section>
      <section aria-label="Story"><h4>Story</h4><Words lines className="story" label="Story" hint="Where do they come from? What do they want?" max={12_000} value={String(config.story ?? '')} onSave={story => setConfig({ story })} /></section>
      <section aria-label="References"><h4>References</h4>
        <div className="refs">{others.map(p => shot(p, false))}{coming.map(c => <span key={c.id} className="ref coming">{c.preview && <img src={c.preview} alt="" />}<progress value={c.part || undefined} /></span>)}<button type="button" className="ref add" aria-label="Add reference pictures" title="Add reference pictures" onClick={() => choose(false)}><Plus size={18} /></button></div></section>
    </div>
  )
}
/** React's onChange fires with every move in the colour picker. The browser's own fires once, when it's closed. */
function Dye({ input, onPick }: { input: React.RefObject<HTMLInputElement | null>; onPick: (hex: string) => void }) {
  const pick = useRef(onPick)
  pick.current = onPick
  useEffect(() => { const el = input.current, done = () => pick.current(el!.value); el?.addEventListener('change', done); return () => el?.removeEventListener('change', done) })
  return null
}
export function Settings({ block }: BlockProps) {
  return <><p className="dim"><Pencil size={13} /> Click any text on the sheet to change it. Drop pictures anywhere on it, or drag artworks over.</p>
    <p className="dim">Right-click a picture to make it the portrait or to take its colours.{deskId(block.board) ? ' Everyone on this board can write here.' : ''}</p></>
}
