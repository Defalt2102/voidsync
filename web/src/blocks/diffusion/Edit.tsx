/** The Image Edit tab of Forge: a picture, what should change, and whatever the extension lets one set for it. */
import { useRef, useState, type DragEvent } from 'react'
import { Brush, ImagePlus, Repeat2, Dices, X } from 'lucide-react'
import type { Forge, ForgeEdit, ForgeSource, ForgeStock } from '../../../../shared/types.ts'
import { endSize, resolved } from '../../../../shared/forge.ts'
import { Segmented, Toggle } from '../../components/ui.tsx'
import { errorText } from '../../lib/api.ts'
import { useOver } from '../../lib/over.ts'
import { maybePictures, sourcesIn, type Source } from '../../lib/pictures.ts'
import { useThumb } from '../../lib/thumb.ts'
import { giveEdit, paintEdit, setEdit, type Slot } from '../../state/forge.ts'
import { useSession } from '../../state/session.ts'
import { toast } from '../../state/ui.ts'
import { nice } from './Shelf.tsx'
import { Choose, Slide } from './Slide.tsx'
import { Paint } from './Paint.tsx'

export function Edit({ it, e, stock, trouble, desk, block, onSend }: { it: Forge; e: ForgeEdit; stock: ForgeStock | null; trouble: string | null; desk: number | null; block: string; onSend: () => void }) {
  const [busy, setBusy] = useState<Slot | null>(null), [painting, setPainting] = useState(false), put = (now: Partial<ForgeEdit>) => setEdit(desk, block, now)
  const give = (slot: Slot, from: Source | { made: string } | null) => { setBusy(slot); giveEdit(desk, block, slot, from).catch(x => toast(errorText(x))).finally(() => setBusy(null)) }
  const how = Array.isArray(stock?.edit) ? resolved(e, stock.edit) : null, src = e.source
  if (!how) return <p className={trouble || stock ? 'error' : 'dim'} role={trouble || stock ? 'alert' : undefined}>{trouble ?? (typeof stock?.edit === 'string' ? stock.edit : 'Asking Forge…')}</p>
  const { model, profile } = how, fibo = model.kind !== 'qwen', newest = it.pics.find(p => p.id !== src?.id), last = it.pics.find(p => p.edited)?.seed, models = stock!.edit as Exclude<ForgeStock['edit'], string>
  const { cw, ch, w, h } = endSize(e), ends = `Ends up at ${w} × ${h}`, anew = { steps: 0, cfg: 0, sampler: '', scheduler: '', cache: null, shift: 0 }
  const edge = (k: 'left' | 'right' | 'top' | 'bottom', label: string, side: number) => <Slide label={label} value={e[k]} min={-Math.round(side * 0.9 / 8) * 8} max={1024} step={8} show={e[k] ? `${e[k] > 0 ? '+' : ''}${e[k]}` : '0'} onChange={v => put({ [k]: v })} />
  return <>
    {trouble && <p className="error" role="alert">{trouble}</p>}
    {models.length > 1 ? <Choose label="Model" value={model.name} options={models.map(m => [m.name, nice(m.name)])} onChange={v => put({ model: v, profile: '', ...anew })} /> : <p className="dim sd-with">With {nice(model.name)}</p>}
    {(!model.encoder || !model.vae) && <><p className="dim">None of Forge’s files is named like {!model.encoder && !model.vae ? 'the text encoder and VAE' : model.encoder ? 'the VAE' : 'the text encoder'} for this model. Pick {!model.encoder && !model.vae ? 'them' : 'it'} here.</p>
      <div className="sd-two">{!model.encoder && <Choose label="Text encoder" value={how.encoder} options={[['', 'Pick one'], ...model.others.map(n => [n, nice(n)] as [string, string])]} onChange={encoder => put({ encoder })} />}
        {!model.vae && <Choose label="VAE" value={how.vae} options={[['', 'Pick one'], ...model.others.map(n => [n, nice(n)] as [string, string])]} onChange={vae => put({ vae })} />}</div></>}
    <div className="field"><span className="label">Picture</span>
      <Drop slot="source" pic={src} busy={busy === 'source'} onGive={give} canvas={e.canvas && src ? { cw, ch, e } : undefined} mask={e.mask} />
      <div className="sd-adds">
        {src && <button type="button" className="btn" onClick={() => setPainting(true)}><Brush size={15} />{e.mask ? 'Change the painting' : 'Paint over an area'}</button>}
        {e.mask && <button type="button" className="btn" onClick={() => void paintEdit(desk, block, src!, null).catch(x => toast(errorText(x)))}>Whole picture again</button>}
        {newest && <button type="button" className="btn" onClick={() => give('source', { made: newest.id })}><Repeat2 size={15} />Use the newest one</button>}</div></div>
    <label className="field"><span className="label">What should change</span>
      <textarea rows={3} value={e.prompt} maxLength={6000} placeholder="Make it night, with lights in the windows" onChange={x => put({ prompt: x.target.value })} onKeyDown={x => { if (x.key === 'Enter' && (x.ctrlKey || x.metaKey)) { x.preventDefault(); onSend() } }} /></label>
    {fibo && <label className="field"><span className="label">The finished picture, if you want to describe it</span><textarea rows={2} value={e.describe} maxLength={6000} onChange={x => put({ describe: x.target.value })} /></label>}
    {model.kind === 'dev' && <label className="field"><span className="label">Negative prompt</span><textarea rows={2} value={e.negative} maxLength={6000} onChange={x => put({ negative: x.target.value })} /></label>}
    <div className="field"><span className="label">More pictures</span><div className="sd-two"><Drop slot="second" pic={e.second} busy={busy === 'second'} onGive={give} /><Drop slot="third" pic={e.third} busy={busy === 'third'} onGive={give} /></div>
      <small className="dim">{fibo ? 'Call them <image_2> and <image_3> above.' : 'Call them image 2 and image 3 above.'}</small></div>

    <Toggle label="Crop or extend" hint={e.canvas && src ? ends : 'Cuts edges off, or paints more around it'} on={e.canvas} onChange={canvas => put({ canvas })} />
    {e.canvas && src && <div className="sd-more"><div className="sd-two">{edge('left', 'Left', src.w)}{edge('right', 'Right', src.w)}</div><div className="sd-two">{edge('top', 'Top', src.h)}{edge('bottom', 'Bottom', src.h)}</div>
      <Slide label="Soft seam" value={e.seam} min={0} max={128} step={4} onChange={seam => put({ seam })} /></div>}

    {model.profiles.length > 1 && <div className="field"><span className="label">Quality</span><div className="sd-presets" role="group" aria-label="Quality">{model.profiles.map(p => <button key={p.name} type="button" aria-pressed={p === profile} onClick={() => put({ profile: p.name, ...anew })}>{p.name}</button>)}</div></div>}
    <div className="sd-two"><Choose label="Resolution" value={String(e.resolution)} options={[...new Set([512, 768, 1024, 1536, 2048, e.resolution])].filter(Boolean).sort((a, b) => a - b).map(n => [String(n), String(n)] as [string, string]).concat([['0', 'As it is']])} onChange={v => put({ resolution: +v })} />
      <Slide label="Pictures" value={e.count} min={1} max={8} onChange={count => put({ count })} /></div>
    <div className="field"><span className="label">Seed</span><div className="sd-seed"><input inputMode="numeric" aria-label="Seed" placeholder="Random" value={e.seed === '-1' ? '' : e.seed} onChange={x => put({ seed: x.target.value.replace(/\D/g, '').slice(0, 20) || '-1' })} />
      <button type="button" className="icon-btn" aria-label="New seed each time" title="New seed each time" disabled={e.seed === '-1'} onClick={() => put({ seed: '-1' })}><Dices size={16} /></button>
      <button type="button" className="icon-btn" aria-label="Seed of the last edit" title="Seed of the last edit" disabled={last === undefined || String(last) === e.seed} onClick={() => put({ seed: String(last) })}><Repeat2 size={16} /></button></div></div>
    {(!e.mask || e.canvas) && <><Toggle label="A size of its own" hint={src && e.size !== 'off' ? ends : 'Instead of what the resolution gives'} on={e.size !== 'off'} onChange={on => put({ size: on ? 'to' : 'off' })} />
      {e.size !== 'off' && src && <div className="sd-more"><Segmented label="Size" value={e.size} onChange={size => put({ size })} options={[['to', 'Width and height'], ['by', 'Larger or smaller']]} />
        {e.size === 'by' ? <Slide label="Times" value={e.outBy} min={0.25} max={4} step={0.05} show={`${e.outBy} ×`} onChange={outBy => put({ outBy })} />
          : <div className="sd-two"><Slide label="Width" value={w} min={32} max={4096} step={8} onChange={v => put({ outW: v, outH: side(v * ch / cw) })} /><Slide label="Height" value={h} min={32} max={4096} step={8} onChange={v => put({ outH: v, outW: side(v * cw / ch) })} /></div>}</div>}</>}

    <details className="sd-extras"><summary>Extras</summary><div>
      {!e.canvas && how.modes.length > 1 && <Choose label="Way of editing" value={how.mode} options={how.modes} onChange={mode => put({ mode })} />}
      <div className="sd-two"><Slide label="Steps" value={how.steps} min={1} max={Math.max(60, how.steps)} onChange={steps => put({ steps })} />{model.kind === 'dev' && <Slide label="CFG scale" value={how.cfg} min={1} max={15} step={0.5} onChange={cfg => put({ cfg })} />}
        {e.mask && !e.canvas && <Slide label="Soft edge" value={e.feather} min={0} max={64} onChange={feather => put({ feather })} />}</div>
      <div className="sd-two"><Choose label="Sampler" value={how.sampler} options={[...new Set([how.sampler, ...stock!.samplers])]} onChange={sampler => put({ sampler })} />
        <Choose label="Schedule type" value={stock!.schedulers.find(s => s.name === how.scheduler || s.label === how.scheduler)?.name ?? how.scheduler} options={[...stock!.schedulers.some(s => s.name === how.scheduler || s.label === how.scheduler) ? [] : [how.scheduler], ...stock!.schedulers.map(s => [s.name, s.label] as [string, string])]} onChange={scheduler => put({ scheduler })} /></div>
      <Toggle label="Shift after the size" hint="Otherwise as set below" on={e.autoShift} onChange={autoShift => put({ autoShift })} />
      {!e.autoShift && <Slide label="Shift" value={how.shift} min={0.1} max={5} step={0.01} onChange={shift => put({ shift })} />}
      <Toggle label="RoPE adjustment" hint="An experiment. Changes contrast and detail" on={e.rope} onChange={rope => put({ rope })} />
      {!fibo && <Toggle label="Remember pictures between steps" hint="Faster. Turn it off if the graphics card runs out of memory" on={how.cache} onChange={cache => put({ cache })} />}
      <Toggle label="Keep what the file says" hint="The prompt and settings in the original stay in it" on={e.keep} onChange={keep => put({ keep })} />
      {model.encoders.length > 1 && <Choose label="Text encoder" value={how.encoder} options={model.encoders.map(n => [n, nice(n)])} onChange={encoder => put({ encoder })} />}
      {model.vaes.length > 1 && <Choose label="VAE" value={how.vae} options={model.vaes.map(n => [n, nice(n)])} onChange={vae => put({ vae })} />}
    </div></details>
    {painting && src && <Paint source={src} mask={e.mask} onClose={() => setPainting(false)} onSave={b => paintEdit(desk, block, src, b)} />}
  </>
}
const side = (n: number) => Math.min(4096, Math.max(32, Math.round(n)))

function Drop({ slot, pic, busy, onGive, canvas, mask }: { slot: Slot; pic: ForgeSource | null; busy: boolean; onGive: (slot: Slot, from: Source | null) => void; canvas?: { cw: number; ch: number; e: ForgeEdit }; mask?: ForgeSource | null }) {
  const { over, set: setOver, left } = useOver(), file = useRef<HTMLInputElement>(null), me = useSession(s => s.me!), label = slot === 'source' ? 'Drop a picture' : slot === 'second' ? 'Image 2' : 'Image 3', hide = pic?.explicit && !me.explicit
  const take = (all: Source[]) => { if (all.length) onGive(slot, all[0]); else toast('There’s no picture in what you dropped.') }
  const { cw, ch, e } = canvas ?? { cw: pic?.w ?? 1, ch: pic?.h ?? 1, e: { left: 0, top: 0 } }, at = pic && { left: `${e.left / cw * 100}%`, top: `${e.top / ch * 100}%`, width: `${pic.w / cw * 100}%`, height: `${pic.h / ch * 100}%` }
  return (
    <div className={`sd-drop is-${slot} ${over ? 'over' : ''}`} onDragOver={(x: DragEvent) => { if (maybePictures(x.dataTransfer.types)) { x.preventDefault(); x.stopPropagation(); x.dataTransfer.dropEffect = 'copy'; setOver(x) } }} onDragLeave={left}
      onDrop={(x: DragEvent) => { setOver(false); if (maybePictures(x.dataTransfer.types)) { x.preventDefault(); x.stopPropagation(); take(sourcesIn(x.dataTransfer)) } }}>
      <input ref={file} type="file" hidden accept="image/*" onChange={x => { const f = x.target.files![0]; x.target.value = ''; if (f) onGive(slot, { file: f }) }} />
      <button type="button" aria-label={pic ? `${label}. Pick another` : label} disabled={busy} onClick={() => file.current!.click()} onPaste={x => { const all = sourcesIn(x.clipboardData); if (all.length) { x.preventDefault(); take(all) } }}>
        {busy ? <span>Getting it…</span> : pic && !hide ? <span className="sd-frame" style={{ aspectRatio: `${cw} / ${ch}`, ['--shape' as string]: cw / ch }}><Shown pic={pic} style={at!} />{mask && <img className="sd-over" src={`/api/files/${mask.id}`} alt="Painted over" draggable={false} style={at!} />}</span>
          : pic ? <span>An explicit picture</span> : <><ImagePlus size={slot === 'source' ? 24 : 18} /><span>{label}</span>{slot === 'source' && <small>From anywhere in VoidSync, or click to choose</small>}</>}</button>
      {pic && !busy && <button type="button" className="icon-btn" aria-label={`Take ${slot === 'source' ? 'the picture' : label.toLowerCase()} out`} onClick={() => onGive(slot, null)}><X size={15} /></button>}
    </div>
  )
}
function Shown({ pic, style }: { pic: ForgeSource; style: object }) {
  const { ref, src, onError } = useThumb(`/api/files/${pic.id}`, 500)
  return <img ref={ref} src={src} onError={onError} alt="" draggable={false} style={style} />
}
