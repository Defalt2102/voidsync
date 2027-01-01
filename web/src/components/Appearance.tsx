/** How VoidSync looks for you: dark or light, the accent colour of everything that hasn't one of its own, and the rest of shared/look.ts. */
import { useRef, useState, type DragEvent } from 'react'
import { Check, ChevronDown, ImagePlus, Moon, Sun } from 'lucide-react'
import { LOOK, MAX_BLUR, MAX_CLEAR, MAX_DIM, PIC, type Look } from '../../../shared/look.ts'
import { ACCENT } from '../../../shared/types.ts'
import { wearPicture } from '../lib/background.ts'
import { errorText } from '../lib/api.ts'
import { maybePictures, sourcesIn, fetchSource } from '../lib/pictures.ts'
import { FolderSelect } from '../lib/pool.tsx'
import { toast } from '../state/ui.ts'
import { paintAccent, paintLook, setLight, toggleTheme, updateMe, useSession } from '../state/session.ts'
import { accents } from './BlockFrame.tsx'
import { usePhone } from './Phone.tsx'
import { Skins } from './Skins.tsx'
import { Themes } from './Themes.tsx'
import { useOver } from '../lib/over.ts'
import { Segmented, Toggle } from './ui.tsx'

export function Appearance() {
  const theme = useSession(s => s.theme), accent = useSession(s => s.accent), box = useRef<HTMLDivElement>(null), later = useRef(0)
  /** Shown at once, saved once it stays. */
  const pick = (hue: number, wait = 0) => { paintAccent(hue); clearTimeout(later.current); later.current = window.setTimeout(() => void updateMe({ accent: hue }), wait) }
  return (
    <section className="looks">
      <h3>Appearance</h3>
      <div className="field"><span className="label">Theme</span>
        <div ref={box}><Segmented label="Theme" value={theme} options={[['dark', <><Moon size={15} />Dark</>], ['light', <><Sun size={15} />Light</>]]} onChange={t => { if (t !== theme) toggleTheme(box.current!.getBoundingClientRect()) }} /></div></div>
      <div className="field"><span className="label">Accent colour</span>
        <div className="swatches" role="radiogroup" aria-label="Accent colour">
          {Object.entries(accents).map(([name, hue]) => (
            <button key={name} type="button" role="radio" aria-checked={accent === hue} aria-label={name} title={hue === ACCENT ? `${name}, the usual one` : name} style={{ '--hue': hue } as any} onClick={() => pick(hue)}>{accent === hue && <Check size={15} />}</button>))}
        </div>
        <input className="hue accent" type="range" min={0} max={359} value={accent} aria-label="Any accent colour" onChange={e => pick(+e.target.value, 350)} />
        <small>Blocks and groups with a colour of their own keep it.</small></div>
      <Themes />
      <Rest />
    </section>
  )
}

/** A picture, or a folder whose pictures take turns, and how much it steps back behind the blocks. */
function OwnPicture({ look, set }: { look: Look; set: (p: Partial<Look>, wait?: number) => void }) {
  const pic = look.pic ?? PIC, file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), { over, set: setOver, left } = useOver()
  const put = (p: Partial<typeof pic>, wait = 0) => set({ pic: { ...pic, ...p } }, wait)
  const take = (job: Promise<Blob>) => { setBusy(true); job.then(b => wearPicture(b)).catch(e => toast(errorText(e))).finally(() => setBusy(false)) }
  const drop = (e: DragEvent) => {
    if (!maybePictures(e.dataTransfer.types)) return
    e.preventDefault(); setOver(false)
    const [s] = sourcesIn(e.dataTransfer)
    if (s) take(fetchSource(s).then(r => { if ('blob' in r) return r.blob; throw new Error('That website doesn’t hand out its picture. Save it first, then choose it here.') }))
  }
  return (
    <div className={`own-back ${over ? 'over' : ''}`} onDragOver={e => { if (maybePictures(e.dataTransfer.types)) { e.preventDefault(); setOver(e) } }} onDragLeave={left} onDrop={drop}>
      <input ref={file} type="file" hidden accept="image/*" onChange={e => { const [f] = e.target.files!; e.target.value = ''; if (f) take(Promise.resolve(f)) }} />
      <Segmented label="What to show" value={pic.folder ? 'folder' : 'file'} options={[['file', 'One picture'], ['folder', 'From my collection']]} onChange={v => put(v === 'folder' ? { folder: 'all', file: null } : { folder: null })} />
      {pic.folder ? <div className="row"><FolderSelect value={pic.folder} onChange={folder => put({ folder })} /><select aria-label="How often it changes" value={pic.every} onChange={e => put({ every: +e.target.value })}>{[[1, 'Every minute'], [10, 'Every 10 minutes'], [30, 'Every half hour'], [60, 'Every hour'], [1440, 'Every day']].map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select></div>
        : <button type="button" className="pick" disabled={busy} onClick={() => file.current!.click()} style={pic.file ? { backgroundImage: `url(/api/files/${pic.file})` } : undefined}><span><ImagePlus size={16} />{busy ? 'Getting it ready…' : pic.file ? 'Choose another' : 'Choose a picture, or drop one here'}</span></button>}
      <label className="field"><span className="pair label">Blur<output>{pic.blur ? `${pic.blur} px` : 'Off'}</output></span><input type="range" min={0} max={MAX_BLUR} step={1} value={pic.blur} aria-label="Blur" onChange={e => put({ blur: +e.target.value }, 350)} /></label>
      <label className="field"><span className="pair label">Dim<output>{pic.dim ? `${pic.dim} %` : 'Off'}</output></span><input type="range" min={0} max={MAX_DIM} step={5} value={pic.dim} aria-label="Dim" onChange={e => put({ dim: +e.target.value }, 350)} /></label>
      <small>You can also right-click any artwork and pick “Use as background”.</small>
    </div>
  )
}

function Rest() {
  const look = useSession(s => s.look), light = useSession(s => s.light), phone = usePhone(), later = useRef(0), [before, setBefore] = useState<Look | null>(null), usual = JSON.stringify({ ...look, pic: null }) === JSON.stringify(LOOK)
  const set = (p: Partial<Look>, wait = 0) => { const next = { ...look, ...p }; setBefore(null); paintLook(next); clearTimeout(later.current); later.current = window.setTimeout(() => void updateMe({ look: next }), wait) }
  /** One step of three or four. Values in between, from another version, light up none. */
  const steps = (label: string, key: 'round' | 'text', options: [number, string][]) => <div className="field"><span className="label">{label}</span><Segmented label={label} value={String(look[key])} options={options.map(([n, l]) => [String(n), l])} onChange={v => set({ [key]: +v })} /></div>
  return <>
    {steps('Text size', 'text', [[0.92, 'Small'], [1, 'Normal'], [1.12, 'Large'], [1.25, 'Larger']])}
    <details className="fold"><summary><span><b>Background</b><small>{phone ? 'Its colour' : 'Pattern, your own picture, colour'}</small></span><ChevronDown size={17} /></summary><div>
    {!phone && <div className="field"><span className="label">Background</span><Segmented label="Background" value={look.back} options={[['dots', 'Dots'], ['grid', 'Grid'], ['stars', 'Stars'], ['plain', 'Plain']]} onChange={back => set({ back })} />
      <Segmented label="More backgrounds" value={look.back} options={[['nebula', 'Nebula'], ['aurora', 'Aurora'], ['retro', 'Retro'], ['paper', 'Paper']]} onChange={back => set({ back })} />
      <Segmented label="Scenes" value={look.back} options={[['galaxy', 'Galaxy'], ['moonrise', 'Moonrise'], ['jellyfish', 'Jellyfish'], ['blossom', 'Blossom']]} onChange={back => set({ back })} />
      <Segmented label="Your own background" value={look.back} options={[['picture', <><ImagePlus size={15} />Your own picture</>]]} onChange={back => set({ back, pic: look.pic ?? PIC })} />
      {look.back === 'picture' && <OwnPicture look={look} set={set} />}</div>}
    <div className="field"><span className="pair label">Colour of the background{look.tint && <button type="button" className="link" onClick={() => set({ tint: null })}>Usual violet</button>}</span>
      <input className="hue" type="range" min={0} max={359} value={Math.round(look.tint?.[0] ?? 297)} aria-label="Colour of the background" onChange={e => set({ tint: [+e.target.value, look.tint?.[1] ?? 1] }, 350)} />
      <small>The Palette block can take it from a picture.</small></div>
    </div></details>
    <details className="fold"><summary><span><b>Blocks</b><small>{phone ? 'Corners' : 'Style, see-through, corners'}</small></span><ChevronDown size={17} /></summary><div>
    {!phone && <div className="field"><span className="label">Style of the blocks</span><Skins all value={look.skin} onChange={skin => set({ skin: skin ?? 'plain' })} /><small>Any block can have its own, in its settings.</small></div>}
    {!phone && <label className="field"><span className="pair label">See-through blocks<output>{look.clear ? `${look.clear} %` : 'Off'}</output></span><input type="range" min={0} max={MAX_CLEAR} step={5} value={look.clear} aria-label="See-through blocks" onChange={e => set({ clear: +e.target.value }, 350)} /></label>}
    {steps('Corners', 'round', [[0.3, 'Sharp'], [1, 'Soft'], [1.5, 'Round']])}
    </div></details>
    <details className="fold"><summary><span><b>Speed and motion</b><small>Light mode, calmer animations</small></span><ChevronDown size={17} /></summary><div>
    <Toggle label="Light mode" hint="Uses less memory and power: a plain background, calm animations and empty conveyor belts. Only on this device, and your look is back when you turn it off." on={light} onChange={setLight} />
    <Toggle label="Calmer animations" hint="Things fade in and out instead of flying and bouncing." on={look.calm} onChange={calm => set({ calm })} />
    </div></details>
    {before ? <button type="button" className="btn" onClick={() => set(before)}>Undo</button> : !usual && <button type="button" className="btn" onClick={() => { set({ ...LOOK, pic: look.pic }); setBefore(look) }}>Back to the usual look</button>}
  </>
}
