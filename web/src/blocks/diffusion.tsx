/** Stable Diffusion: makes pictures with the owner's Forge. Everyone on a shared board sees the same, live. See server/forge.ts. */
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { ArrowLeftRight, Brush, ChevronDown, ImageUp, Dices, EyeOff, FolderDown, ImagePlus, Layers, Maximize2, Repeat2, ScrollText, Sparkles, Square, Trash2, WandSparkles } from 'lucide-react'
import type { Forge, ForgePic, ForgeSet, Pic } from '../../../shared/types.ts'
import { withPreset } from '../../../shared/forge.ts'
import { Segmented, Toggle } from '../components/ui.tsx'
import { api, errorText } from '../lib/api.ts'
import { dragPic } from '../lib/drag.ts'
import { copyItem, folderItem, offer, saveItem, type Section } from '../lib/menu.ts'
import { lorasIn, SHAPES, withLora } from '../lib/prompt.ts'
import { canCopyPictures, copyPicture, keepFile } from '../lib/save.ts'
import { starOf } from '../lib/star.ts'
import { usePull } from '../lib/pull.ts'
import { useThumb } from '../lib/thumb.ts'
import { deskId, desks } from '../state/desks.ts'
import { forgeAt, giveEdit, lookForStock, saveForge, setForge, useForge, useForges } from '../state/forge.ts'
import { useSession } from '../state/session.ts'
import { openArt, toast } from '../state/ui.ts'
import { Edit } from './diffusion/Edit.tsx'
import { Prompt } from './diffusion/Prompt.tsx'
import { Cover, nice, Shelf, type Kind } from './diffusion/Shelf.tsx'
import { Slide } from './diffusion/Slide.tsx'
import type { BlockProps } from './registry.ts'
import './diffusion.css'

const say = (p: Promise<unknown>, done?: string) => void p.then(() => done && toast(done), e => toast(errorText(e)))
/** As the rest of VoidSync knows pictures: to drag, keep and open. */
const asPic = (p: ForgePic): Pic => ({ id: p.id, src: `/api/files/${p.id}`, w: p.w, h: p.h, title: p.title || 'Picture', by: p.by, pos: 0, explicit: p.explicit })

type Tab = 'make' | 'edit'
export function View({ block }: BlockProps) {
  const desk = deskId(block.board), it = useForge(desk, block.id), me = useSession(s => s.me!), mayUse = me.admin || !!it?.open, [tab, setTab] = useState<Tab>('make')
  if (!it) return <div className="sd state"><p className="dim">Opening…</p></div>
  return <div className={`sd ${mayUse ? '' : 'watch'}`}><Stage it={it} at={forgeAt(desk, block.id)} mayUse={mayUse} desk={desk} onTab={setTab} onEdit={id => { setTab('edit'); say(giveEdit(desk, block.id, 'source', { made: id })) }} />{mayUse ? <Controls it={it} tab={tab} onTab={setTab} set={{ ...it.set, ...it.draft }} desk={desk} block={block.id} /> : <Told set={it.set} />}</div>
}

/** What's being made right now, or the picture someone picked from the row below. */
function Stage({ it, at, mayUse, desk, onTab, onEdit }: { it: Forge; at: string; mayUse: boolean; desk: number | null; onTab: (t: Tab) => void; onEdit: (id: string) => void }) {
  const me = useSession(s => s.me!), people = desks.use(s => (desk ? s.all[desk]?.members : undefined)), [picked, setPicked] = useState<string | null>(null), [bare, setBare] = useState(false)
  const job = it.jobs.find(j => !j.ahead), waiting = it.jobs.length - (job ? 1 : 0), newest = it.pics[0]?.id, pic = it.pics.find(p => p.id === picked) ?? (job ? undefined : it.pics[0])
  // A new one is what everyone wants to see.
  useEffect(() => { setPicked(null) }, [newest, job?.id])
  const covered = (p: { explicit: boolean; by: number }) => p.explicit && !me.explicit && p.by !== me.id && !bare, shown = pic ?? job
  const who = (id: number) => (id === me.id ? 'You' : people?.find(m => m.id === id)?.displayName ?? 'Someone')
  const menu = (p: ForgePic): Section[] => { const as = asPic(p), star = starOf(as)!; return [
    [{ label: 'View picture', icon: Maximize2, run: () => view(p) }, mayUse && { label: 'Edit it', icon: ImageUp, run: () => onEdit(p.id) }, mayUse && { label: 'Use its settings again', icon: Repeat2, run: () => { onTab(p.edited ? 'edit' : 'make'); say(api('POST', `${at}/pics/${p.id}/again`), 'Everything is as it was for this picture.') } }],
    [saveItem(star), folderItem([star])],
    [{ label: 'Download picture', icon: FolderDown, run: () => say(keepFile(as)) }, canCopyPictures() && { label: 'Copy picture', icon: ImagePlus, run: () => say(copyPicture(as.src), 'Picture copied.') }, copyItem('Copy seed', String(p.seed))],
    [(me.admin || p.by === me.id) && { label: 'Remove', icon: Trash2, danger: true, run: () => say(api('DELETE', `${at}/pics/${p.id}`)) }],
  ] }
  const view = (p: ForgePic) => { const all = it.pics.filter(x => !covered(x)); openArt(all.map(x => starOf(asPic(x))!), Math.max(0, all.indexOf(p))) }
  const part = job?.part ?? 0
  return (
    <section className="sd-stage">
      <div className="sd-view">
        {shown && covered(shown) ? <button type="button" className="sd-cover" onClick={() => setBare(true)}><EyeOff size={18} />Explicit. Show it</button>
          : pic ? <Made key={pic.id} pic={pic} onOpen={() => view(pic)} menu={() => menu(pic)} />
          : job ? (job.shot ? <img className="sd-live" src={`/api${at}/preview/${job.id}/${job.shot}`} alt="What’s being made" draggable={false} style={{ aspectRatio: `${job.w} / ${job.h}` }} /> : <div className="sd-brew"><i /><WandSparkles size={26} /></div>)
          : <div className="sd-none"><Sparkles size={26} /><b>Nothing made yet</b><small>{mayUse ? 'Write what you want to see and press Generate.' : 'Pictures show up here while they’re being made.'}</small></div>}
      </div>
      {job && <div className="sd-progress" role="status"><progress value={job.part ?? undefined} aria-label="Progress" /><span>{job.stopping ? 'Stopping…' : job.part === null ? 'Getting ready…' : `${Math.round(part * 100)} %${job.left ? `, ${job.left} s left` : ''}`}</span><small>{who(job.by)}{waiting > 0 && `, ${waiting} more waiting`}</small></div>}
      {!job && waiting > 0 && <div className="sd-progress" role="status"><progress aria-label="Progress" /><span>Waiting, {it.jobs[0].ahead} before this one</span></div>}
      {it.error && !job && <p className="error" role="alert">{it.error}</p>}
      {(it.pics.length > 1 || (job && it.pics.length > 0)) && <ul className="sd-roll" aria-label="Pictures made here">
        {job && <li><button type="button" className="sd-now" aria-pressed={!pic} aria-label="The one being made" onClick={() => setPicked(null)}><WandSparkles size={18} /></button></li>}
        {it.pics.map(p => <Small key={p.id} pic={p} on={p === pic} covered={covered(p)} onPick={() => setPicked(p.id)} onOpen={() => view(p)} menu={() => menu(p)} />)}</ul>}
    </section>
  )
}
function Made({ pic, onOpen, menu }: { pic: ForgePic; onOpen: () => void; menu: () => Section[] }) {
  const as = asPic(pic), pull = usePull(as.src, useThumb(as.src, 900))
  return <img {...pull} className="sd-made pull" alt={as.title} title="Drag it anywhere, or click to open it" onDragStart={(e: DragEvent) => dragPic(e, as)} onClick={onOpen} onContextMenu={e => offer(e, ...menu())} style={{ aspectRatio: `${pic.w} / ${pic.h}` }} />
}
function Small({ pic, on, covered, onPick, onOpen, menu }: { pic: ForgePic; on: boolean; covered: boolean; onPick: () => void; onOpen: () => void; menu: () => Section[] }) {
  const as = asPic(pic), { ref, src, onError } = useThumb(as.src, 90)
  // Firefox doesn't drag buttons.
  return <li><div role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick() } }} aria-pressed={on} aria-label={covered ? 'Explicit picture' : as.title} draggable={!covered} onDragStart={e => dragPic(e, as)} onClick={onPick} onDoubleClick={() => { if (!covered) onOpen() }} onContextMenu={e => { if (!covered) offer(e, ...menu()) }}>
    {covered ? <EyeOff size={16} /> : <img ref={ref} src={src} onError={onError} alt="" draggable={false} />}</div></li>
}

/** For those who only watch. */
function Told({ set }: { set: ForgeSet }) {
  return <section className="sd-told">
    {set.prompt ? <p>{set.prompt}</p> : <p className="dim">No prompt yet.</p>}
    <small>{[set.model && nice(set.model), `${set.w} × ${set.h}`, `${set.steps} steps`, ...set.styles].filter(Boolean).join(', ')}</small></section>
}

const round8 = (n: number) => Math.min(2048, Math.max(256, Math.round(n / 8) * 8))

function Controls({ it, tab, onTab, set, desk, block }: { it: ReturnType<typeof useForge> & {}; tab: Tab; onTab: (t: Tab) => void; set: ForgeSet; desk: number | null; block: string }) {
  const me = useSession(s => s.me!), stock = useForges(s => s.stock), trouble = useForges(s => s.trouble), [shelf, setShelf] = useState<Kind | null>(null), [busy, setBusy] = useState(false), at = forgeAt(desk, block)
  const put = (now: Partial<ForgeSet>) => setForge(desk, block, now), scroll = useRef<HTMLDivElement>(null), mine = it.jobs.filter(j => me.admin || j.by === me.id), own = mine.find(j => !j.ahead) ?? mine[0]
  useEffect(() => { void lookForStock(desk, block) }, [block])
  // Forge was off. It's there as soon as it's on.
  useEffect(() => { if (!trouble) return; const t = setInterval(() => void lookForStock(desk, block), 15_000); return () => clearInterval(t) }, [trouble])
  const show = (k: Kind) => { setShelf(k); void lookForStock(desk, block, true) }
  async function go() {
    setBusy(true)
    try { if (await saveForge(desk, block)) await api('POST', `${at}/jobs`, { tab }) } catch (e) { toast(errorText(e)) }
    setBusy(false)
  }
  const loras = lorasIn(set.prompt), last = it.pics.find(p => !p.edited)?.seed as number | undefined, presets = stock?.presets ?? [], preset = presets.find(p => p.name === set.preset)
  if (shelf) return <section className="sd-side"><Shelf kind={shelf} set={set} stock={stock} trouble={trouble} at={at} put={put} onClose={() => setShelf(null)} /></section>
  const model = set.model || stock?.model || ''
  return (
    <section className="sd-side">
      <div className="sd-tabs"><Segmented label="What to do" value={tab} onChange={t => { onTab(t); scroll.current?.scrollTo(0, 0) }} options={[['make', 'Create'], ['edit', 'Image edit']]} /></div>
      <div className="sd-form" ref={scroll}>
        {tab === 'edit' ? <Edit it={it} e={{ ...it.edit, ...it.drafted }} stock={stock} trouble={trouble} desk={desk} block={block} onSend={() => void go()} /> : <>
        {trouble && <p className="error" role="alert">{trouble}</p>}
        {presets.length > 0 && <div className="field"><span className="label">Preset</span><div className="sd-presets" role="group" aria-label="Preset">{presets.map(p => <button key={p.name} type="button" aria-pressed={p === preset} onClick={() => put(withPreset(set, p))}>{p.name}</button>)}</div></div>}
        <button type="button" className="sd-model" onClick={() => show('model')}><Cover at={at} kind="model" name={model} /><span><small>Model</small><b>{model ? nice(model) : stock ? 'Pick a model' : 'Asking Forge…'}</b></span><ChevronDown size={16} /></button>
        <Prompt label="Prompt" rows={4} value={set.prompt} placeholder="What do you want to see?" at={at} stock={stock} onChange={prompt => put({ prompt })} onSend={() => void go()} />
        <div className="sd-adds">
          <button type="button" className="btn" onClick={() => show('lora')}><Layers size={15} />LoRAs{loras.length > 0 && <b>{loras.length}</b>}</button>
          <button type="button" className="btn" onClick={() => show('style')}><Brush size={15} />Styles{set.styles.length > 0 && <b>{set.styles.length}</b>}</button>
          <button type="button" className="btn" onClick={() => show('embedding')}><Sparkles size={15} />Embeddings</button>
          {stock?.chants && <button type="button" className="btn" onClick={() => show('chant')}><ScrollText size={15} />Chants</button>}</div>
        {loras.map(l => <Slide key={l.name} label={nice(l.name)} value={l.weight} min={Math.min(0, l.weight)} max={Math.max(1.5, l.weight)} step={0.05} onChange={v => put({ prompt: withLora(set.prompt, l.name, v) })} />)}
        <Prompt label="Negative prompt" rows={2} value={set.negative} placeholder="What shouldn’t be in it" at={at} stock={stock} negative onChange={negative => put({ negative })} />

        <div className="field"><span className="label">Size</span>
          <div className="sd-shapes" role="group" aria-label="Shape">{SHAPES.map(([n, w, h]) => <button key={n} type="button" aria-pressed={set.w === w && set.h === h} onClick={() => put({ w, h })}><i style={{ aspectRatio: `${w} / ${h}`, [w > h ? 'width' : 'height']: 22 }} />{n}</button>)}</div></div>
        <div className="sd-size"><Slide label="Width" value={set.w} min={256} max={2048} step={8} onChange={v => put({ w: round8(v) })} />
          <button type="button" className="icon-btn" aria-label="Swap width and height" onClick={() => put({ w: set.h, h: set.w })}><ArrowLeftRight size={16} /></button>
          <Slide label="Height" value={set.h} min={256} max={2048} step={8} onChange={v => put({ h: round8(v) })} /></div>

        <div className="sd-two"><Slide label="Steps" value={set.steps} min={1} max={Math.max(60, set.steps)} onChange={v => put({ steps: v })} /><Slide label="CFG scale" value={set.cfg} min={1} max={Math.max(15, set.cfg)} step={0.1} onChange={v => put({ cfg: v })} /></div>
        {(preset?.label || set.guide !== null) && <Slide label={preset?.label ?? 'Shift'} value={set.guide ?? 3.5} min={0} max={Math.max(12, set.guide ?? 0)} step={0.05} onChange={v => put({ guide: v })} />}
        <div className="sd-two">
          <label className="field"><span className="label">Sampler</span><select value={set.sampler} onChange={e => put({ sampler: e.target.value })}><option value="">Automatic</option>{(stock?.samplers ?? [set.sampler].filter(Boolean)).map(s => <option key={s}>{s}</option>)}</select></label>
          <label className="field"><span className="label">Schedule type</span><select value={set.scheduler} onChange={e => put({ scheduler: e.target.value })}><option value="">Automatic</option>{(stock?.schedulers ?? [set.scheduler].filter(Boolean).map(name => ({ name, label: name }))).filter(s => s.name.toLowerCase() !== 'automatic').map(s => <option key={s.name} value={s.name}>{s.label}</option>)}</select></label></div>

        <Toggle label="High resolution" hint={set.hires ? `Ends up at ${Math.round(set.w * set.scale)} × ${Math.round(set.h * set.scale)}` : 'Paints it again, larger and with finer detail'} on={set.hires} onChange={hires => put({ hires })} />
        {set.hires && <div className="sd-more">
          <div className="sd-two"><Slide label="Larger by" value={set.scale} min={1.1} max={2.5} step={0.05} show={`${set.scale} ×`} onChange={v => put({ scale: v })} /><Slide label="Denoising" value={set.denoise} min={0.05} max={1} step={0.05} onChange={v => put({ denoise: v })} /></div>
          <div className="sd-two"><label className="field"><span className="label">Upscaler</span><select value={set.upscaler} onChange={e => put({ upscaler: e.target.value })}><option value="">Automatic</option>{(stock?.upscalers ?? [set.upscaler].filter(Boolean)).map(s => <option key={s}>{s}</option>)}</select></label>
            <Slide label="Extra steps" value={set.hiresSteps} min={0} max={Math.max(40, set.hiresSteps)} show={set.hiresSteps ? undefined : 'Same'} onChange={v => put({ hiresSteps: v })} /></div>
          {preset && <div className="sd-two"><Slide label="CFG scale then" value={set.hiresCfg ?? set.cfg} min={1} max={Math.max(15, set.hiresCfg ?? set.cfg)} step={0.1} onChange={v => put({ hiresCfg: v })} />{preset.label && <Slide label={`${preset.label} then`} value={set.hiresGuide ?? set.guide ?? 3.5} min={0} max={Math.max(12, set.hiresGuide ?? 0)} step={0.05} onChange={v => put({ hiresGuide: v })} />}</div>}</div>}

        <div className="sd-two">
          <Slide label="Pictures" value={set.count} min={1} max={4} onChange={v => put({ count: v })} />
          <div className="field"><span className="label">Seed</span><div className="sd-seed"><input inputMode="numeric" aria-label="Seed" placeholder="Random" value={set.seed < 0 ? '' : set.seed} onChange={e => { const v = e.target.value.replace(/\D/g, ''); if (+v <= 4294967295) put({ seed: v ? +v : -1 }) }} />
            <button type="button" className="icon-btn" aria-label="New seed each time" title="New seed each time" disabled={set.seed < 0} onClick={() => put({ seed: -1 })}><Dices size={16} /></button>
            <button type="button" className="icon-btn" aria-label="Seed of the last picture" title="Seed of the last picture" disabled={last === undefined || last === set.seed} onClick={() => put({ seed: last! })}><Repeat2 size={16} /></button></div></div></div>
        {!!stock?.modules.length && <button type="button" className="sd-model" onClick={() => show('module')}><span><small>VAE and text encoders</small><b>{set.modules ? set.modules.map(nice).join(', ') || 'None' : 'As set in Forge'}</b></span><ChevronDown size={16} /></button>}
        <Toggle label="Explicit" hint="Covers it for people who don’t want to see that" on={set.explicit} onChange={explicit => put({ explicit })} />
        </>}
      </div>
      <footer><button type="button" className="btn primary big" disabled={busy || !!trouble || (tab === 'edit' && !it.edit.source)} onClick={() => void go()}><WandSparkles size={17} />{it.jobs.length ? 'Add to the queue' : tab === 'edit' ? 'Edit' : 'Generate'}</button>
        {own && <button type="button" className="btn big" disabled={own.stopping} onClick={() => say(api('DELETE', `${at}/jobs/${own.id}`))}><Square size={15} />Stop</button>}</footer>
    </section>
  )
}

export function Settings({ block }: BlockProps) {
  const desk = deskId(block.board), it = useForge(desk, block.id), me = useSession(s => s.me!)
  if (!it) return null
  return desk ? (me.admin ? <Toggle label="Everyone here can make pictures" hint={it.open ? 'They use your graphics card, and see your models.' : 'Others watch and can drag pictures out.'} on={it.open} onChange={open => say(api('PATCH', forgeAt(desk, block.id), { open }))} />
    : <p className="dim">{it.open ? 'Everyone here can make pictures.' : 'Only admins make pictures here. You can drag them out.'}</p>)
    : <p className="dim">Only you see this one. On a shared board, everyone there sees pictures being made.</p>
}
