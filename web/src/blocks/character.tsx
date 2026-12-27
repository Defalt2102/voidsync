/** Character sheet: one character of your own, with a portrait, facts, colours, a story and reference pictures. Everything is written right where it's shown. */
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { BookOpen, Cake, Copy, Dna, Ellipsis, EyeOff, Hourglass, ImagePlus, Images, Palette, PenLine, Pencil, Pipette, Plus, Quote, Ruler, Trash2, UserRound, X } from 'lucide-react'
import type { Gallery, Pic } from '../../../shared/types.ts'
import { IconButton } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { fromHex, inkOn, shades, toHex } from '../lib/colour.ts'
import { dragPic } from '../lib/drag.ts'
import { mustDraw } from '../lib/honest.ts'
import { lifted, useIntake } from '../lib/intake.ts'
import { copyItem, offer, openMenu, type Section } from '../lib/menu.ts'
import type { Source } from '../lib/pictures.ts'
import { imageUrl } from '../lib/remoteImage.ts'
import { copyText, picture } from '../lib/save.ts'
import { everything, newId, updateAnywhere } from '../state/board.ts'
import { deskId } from '../state/desks.ts'
import { addPictures, bindGallery, galleries, galleryOf, newPicId, removePic, useComing } from '../state/galleries.ts'
import { useSession } from '../state/session.ts'
import { toast, useUI } from '../state/ui.ts'
import type { BlockProps } from './registry.ts'
import './character.css'

interface Tone { hex: string; name: string }
/** What every character has. Each is a setting of its own, so two people can fill in different ones at once. */
const FIXED = [['age', 'Age', Hourglass], ['pronouns', 'Pronouns', Quote], ['species', 'Species', Dna], ['height', 'Height', Ruler], ['birthday', 'Birthday', Cake]] as const
/** One of someone's own, kept under `own:<id>`. `n` is its place. */
interface Own { id: string; label: string; value: string; n: number }
const OWN = 'own:', FIRST = 'first', MOST_OWN = 14, MOST_TONES = 12
const attempt = (p: Promise<unknown>) => void p.catch(e => toast(errorText(e)))

/** Sheets from before 1.63 have one list of facts. This is what it becomes with the next change. */
function moved(config: Record<string, any>): Record<string, unknown> {
  if (!Array.isArray(config.facts)) return {}
  const out: Record<string, unknown> = { facts: undefined }
  config.facts.forEach((f, i) => {
    if (!Array.isArray(f)) return
    const [label, value] = f.map(x => String(x ?? '')), key = FIXED.find(([, name]) => name.toLowerCase() === label.trim().toLowerCase())?.[0]
    if (key && !config[key] && !out[key]) out[key] = value; else if (label || value) out[`${OWN}f${i}`] = { label, value, n: i }
  })
  return out
}
const ownOf = (config: Record<string, any>): Own[] => Object.keys(config).filter(k => k.startsWith(OWN) && config[k] && typeof config[k] === 'object')
  .map(k => ({ id: k.slice(OWN.length), label: String(config[k].label ?? ''), value: String(config[k].value ?? ''), n: Number(config[k].n) || 0 })).sort((a, b) => a.n - b.n || (a.id < b.id ? -1 : 1))

/** A field that looks like plain text and grows with it. Others' changes come in while nobody types here. */
function Words({ value, label, hint, max, lines, className, onSave }: { value: string; label: string; hint: string; max: number; lines?: boolean; className?: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null), timer = useRef(0), latest = useRef<string | null>(null), save = useRef(onSave), text = draft ?? value
  save.current = onSave
  const flush = () => { clearTimeout(timer.current); if (latest.current !== null) { save.current(latest.current); latest.current = null } }
  useEffect(() => flush, [])
  const type = (v: string) => { const t = lines ? v : v.replace(/\s*\n\s*/g, ' '); setDraft(t); latest.current = t; clearTimeout(timer.current); timer.current = window.setTimeout(flush, 500) }
  // The text behind it gives it its height.
  return <span className={`words ${className ?? ''}`} data-text={`${text || hint} `}><textarea rows={1} value={text} maxLength={max} placeholder={hint} aria-label={label} spellCheck={false} onChange={e => type(e.target.value)} onBlur={() => { flush(); setDraft(null) }}
    onKeyDown={e => { if (e.key === 'Escape' || (e.key === 'Enter' && !lines && !e.nativeEvent.isComposing)) { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur() } }} /></span>
}

/** The colours of a picture, from a small copy. */
async function tonesOf(src: string): Promise<string[]> {
  mustDraw()
  const img = await createImageBitmap(await picture(src)), f = Math.min(1, 150 / Math.max(img.width, img.height)), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.width * f)); c.height = Math.max(1, Math.round(img.height * f))
  const g = c.getContext('2d')!
  g.drawImage(img, 0, 0, c.width, c.height); img.close()
  return shades(g.getImageData(0, 0, c.width, c.height).data).map(s => s.hex)
}

export function View({ block, config: given }: BlockProps) {
  const config = { ...given, ...moved(given) } as Record<string, any>
  /** What it's set to right now. Someone else may have changed it since this was drawn. */
  const now = () => { const c = everything()[block.id]?.config ?? {}; return { ...c, ...moved(c) } as Record<string, any> }
  // Also reaches the block when its board was left while typing.
  const set = (p: Record<string, unknown>) => { const c = everything()[block.id]?.config; if (c) updateAnywhere(block.id, { ...moved(c), ...p }) }
  const desk = deskId(block.board), all = galleries.use(s => s.all), loaded = galleries.use(s => s.loaded), from = Number(config.id) || null, it = galleryOf(all, block.id, desk), me = useSession(s => s.me!)
  const [asked, setAsked] = useState(''), [bare, setBare] = useState<string[]>([]), file = useRef<HTMLInputElement>(null), asFace = useRef(false), dye = useRef<HTMLInputElement>(null)
  useEffect(() => { if (from) galleries.need() }, [from])
  useEffect(() => { const place = `${block.id}/${desk}/${from}`; if (loaded && !it && from && asked !== place) { setAsked(place); bindGallery(block.id, desk, from).catch(e => { if (e.status !== 404) toast(errorText(e)) }) } }, [loaded, !it, from, desk, asked])
  useEffect(() => { if (it && it.id !== from) set({ id: it.id }) }, [it?.id, from])

  const kept = ownOf(config), own: Own[] = kept.length ? kept : [{ id: FIRST, label: '', value: '', n: 0 }], tones: Tone[] = Array.isArray(config.tones) ? config.tones : []
  const pics = it?.pics ?? [], face = pics.find(p => p.id === config.face) ?? pics[0], others = pics.filter(p => p !== face), coming = useComing(s => (it ? s[it.id] : undefined)) ?? [], [next, ...rest] = face ? [undefined, ...coming] : coming
  const veiled = (p: Pic) => !!p.explicit && !me.explicit && p.by !== me.id && !bare.includes(p.id)
  async function add(found: Source[], front = false) {
    if (!found.length) return
    const list = found.slice(0, 40), ids = list.map(newPicId), first = front || !face
    try {
      const g = it?.id ?? await bindGallery(block.id, desk, from)
      await addPictures(g, list, undefined, undefined, ids)
      const there: Gallery | undefined = galleries.use.getState().all[g], got = ids.find(id => there?.pics.some(p => p.id === id))
      if (first && got) set({ face: got })
    } catch (e) { toast(errorText(e)) }
  }
  const { over, on } = useIntake(f => void add(f), it?.id)
  const choose = (front: boolean) => { asFace.current = front; file.current!.click() }
  const see = (p: Pic) => (veiled(p) ? setBare([...bare, p.id]) : useUI.setState({ viewer: { kind: 'image', src: imageUrl(p.src), full: p.art?.full, url: p.link ?? p.src, title: p.title || String(config.name ?? '') } }))
  function setOwn(o: Own, p: Partial<Own>) {
    const had = now()[OWN + o.id]
    // Someone took it away meanwhile. The first one is always there.
    if (!had && o.id !== FIRST) return
    const { id: _, ...rest } = { ...o, ...had, ...p }
    set({ [OWN + o.id]: rest })
  }
  const setTones = (change: (t: Tone[]) => Tone[]) => { const t = now().tones; set({ tones: change(Array.isArray(t) ? t : []).slice(0, MOST_TONES) }) }
  const addTones = (list: string[]) => setTones(t => [...t, ...list.filter(h => !t.some(x => x.hex === h)).map(hex => ({ hex, name: '' }))])
  const items = (p: Pic): Section[] => [[p !== face && { label: 'Use as portrait', icon: UserRound, run: () => set({ face: p.id }) }, p === face && { label: 'Choose another portrait', icon: ImagePlus, run: () => choose(true) }, { label: 'Take its colours', icon: Pipette, run: () => attempt(tonesOf(p.src).then(addTones)) }], [{ label: 'Remove picture', icon: Trash2, danger: true, run: () => removePic(it!.id, p) }]]
  const shot = (p: Pic, big: boolean) => <div key={p.id} className={big ? 'face' : 'ref'} onContextMenu={e => offer(e, ...items(p))}>
    <button type="button" className="see" draggable title={p.title || undefined} aria-label={veiled(p) ? 'Explicit picture. Click to see it' : p.title || (big ? 'Portrait' : 'Reference')} onClick={() => see(p)}
      onDragStart={e => { lifted.now = { gallery: it!.id, id: p.id }; dragPic(e, p) }} onDragEnd={() => { lifted.now = null }}><img className={veiled(p) ? 'veiled' : ''} src={imageUrl(big ? p.src : p.thumb ?? p.src)} alt="" loading="lazy" draggable={false} />{veiled(p) && <EyeOff size={18} />}</button>
    <IconButton label={big ? 'Change the portrait' : 'What to do with this picture'} onClick={e => openMenu(e.currentTarget, ...items(p))}><Ellipsis size={15} /></IconButton></div>
  return (
    <div className={`character ${over ? 'over' : ''}`} {...on} style={tones[0] ? { '--tone': tones[0].hex } as CSSProperties : undefined}>
      <input ref={file} type="file" hidden multiple accept="image/*" onChange={e => { const f = [...e.target.files!]; e.target.value = ''; void add(f.map(file => ({ file })), asFace.current) }} />
      <header>
        {face ? shot(face, true) : <button type="button" className="face vacant" onClick={() => choose(true)}>{next?.preview ? <img src={next.preview} alt="" /> : <UserRound size={30} />}<small>{next ? 'Getting it…' : 'Add a portrait'}</small></button>}
        <div className="who">
          <Words className="name" label="Name" hint="Name" max={60} value={String(config.name ?? '')} onSave={name => set({ name })} />
          <Words className="tagline" label="In one line" hint="Who are they, in one line?" max={140} value={String(config.tagline ?? '')} onSave={tagline => set({ tagline })} />
        </div>
      </header>
      <div className="facts" role="group" aria-label="Facts">
        {FIXED.map(([key, name, Icon]) => <label key={key} className="fact"><span className="what"><Icon size={13} />{name}</span><Words label={name} hint="Not set" max={80} value={String(config[key] ?? '')} onSave={v => set({ [key]: v })} /></label>)}
        {own.map(o => <div key={o.id} className="fact"><span className="what"><PenLine size={13} /><Words label="Name of your own field" hint="Own field" max={24} value={o.label} onSave={label => setOwn(o, { label })} />{(o.id !== FIRST || !!(o.label || o.value)) && <IconButton label={`Remove ${o.label || 'this field'}`} onClick={() => set({ [OWN + o.id]: undefined })}><X size={13} /></IconButton>}</span>
          <Words label={o.label || 'Own field'} hint="Not set" max={120} value={o.value} onSave={value => setOwn(o, { value })} /></div>)}
        {kept.length > 0 && kept.length < MOST_OWN && <button type="button" className="fact more" onClick={() => set({ [OWN + newId()]: { label: '', value: '', n: Math.max(0, ...kept.map(o => o.n)) + 1 } })}><Plus size={15} />Add a field</button>}
      </div>
      <section aria-label="Colours"><h4><Palette size={14} />Colours</h4>
        {tones.length > 0 && <ul className="tones">{tones.map(t => <li key={t.hex}><button type="button" style={{ background: t.hex, color: inkOn(t.hex) }} title={`Copy ${t.hex.toUpperCase()}`} aria-label={`Copy ${t.name || t.hex}`} onClick={() => attempt(copyText(t.hex.toUpperCase()).then(() => toast(`${t.hex.toUpperCase()} copied.`)))}
          onContextMenu={e => offer(e, [copyItem(`Copy ${t.hex.toUpperCase()}`, t.hex.toUpperCase()), { label: 'Copy all', icon: Copy, run: () => attempt(copyText(tones.map(x => `${x.name ? `${x.name}: ` : ''}${x.hex.toUpperCase()}`).join('\n')).then(() => toast('Colours copied.'))) }], [{ label: 'Remove', icon: Trash2, danger: true, run: () => setTones(all => all.filter(x => x.hex !== t.hex)) }])}>{t.hex.toUpperCase()}</button>
          <IconButton label={`Remove ${t.name || t.hex}`} onClick={() => setTones(all => all.filter(x => x.hex !== t.hex))}><X size={12} /></IconButton><Words label={`What ${t.hex} is for`} hint="Hair, eyes…" max={24} value={t.name} onSave={name => setTones(all => all.map(x => (x.hex === t.hex ? { ...x, name } : x)))} /></li>)}</ul>}
        {tones.length < MOST_TONES && <div className="dyes"><button type="button" onClick={() => dye.current!.click()}><Plus size={13} />Add a colour</button>{face && <button type="button" onClick={() => attempt(tonesOf(face.src).then(addTones))}><Pipette size={13} />Take from the portrait</button>}
          <input ref={dye} type="color" tabIndex={-1} aria-hidden defaultValue={tones[0]?.hex ?? '#a06cff'} /></div>}
        <Dye input={dye} onPick={hex => addTones([toHex(fromHex(hex))])} />
      </section>
      <section aria-label="Story"><h4><BookOpen size={14} />Story</h4><Words lines className="story" label="Story" hint="Where do they come from? What do they want?" max={12_000} value={String(config.story ?? '')} onSave={story => set({ story })} /></section>
      <section aria-label="References"><h4><Images size={14} />References</h4>
        <div className="refs">{others.map(p => shot(p, false))}{rest.map(c => c && <span key={c.id} className="ref coming">{c.preview && <img src={c.preview} alt="" />}<progress value={c.part || undefined} /></span>)}<button type="button" className="ref add" onClick={() => choose(false)}><ImagePlus size={18} /><small>Add pictures</small></button></div></section>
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
  return <><p className="dim"><Pencil size={13} /> Click any field on the sheet to fill it in. Drop pictures anywhere on it, or drag artworks over.</p>
    <p className="dim">The three dots on a picture make it the portrait or take its colours.{deskId(block.board) ? ' Everyone on this board can write here.' : ''}</p></>
}
