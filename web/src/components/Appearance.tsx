/** How VoidSync looks for you: dark or light, the accent colour of everything that hasn't one of its own, and the rest of shared/look.ts. */
import { useRef, useState } from 'react'
import { Check, Moon, Sun } from 'lucide-react'
import { LOOK, MAX_CLEAR, type Look } from '../../../shared/look.ts'
import { ACCENT } from '../../../shared/types.ts'
import { paintAccent, paintLook, toggleTheme, updateMe, useSession } from '../state/session.ts'
import { accents } from './BlockFrame.tsx'
import { usePhone } from './Phone.tsx'
import { Skins } from './Skins.tsx'
import { Themes } from './Themes.tsx'
import { Segmented, Toggle } from './ui.tsx'

export function Appearance() {
  const theme = useSession(s => s.theme), accent = useSession(s => s.accent), box = useRef<HTMLDivElement>(null), later = useRef(0)
  /** Shown at once, saved once it stays. */
  const pick = (hue: number, wait = 0) => { paintAccent(hue); clearTimeout(later.current); later.current = window.setTimeout(() => void updateMe({ accent: hue }), wait) }
  return (
    <section className="looks">
      <h3>Appearance</h3>
      <Themes />
      <div className="field"><span className="label">Theme</span>
        <div ref={box}><Segmented label="Theme" value={theme} options={[['dark', <><Moon size={15} />Dark</>], ['light', <><Sun size={15} />Light</>]]} onChange={t => { if (t !== theme) toggleTheme(box.current!.getBoundingClientRect()) }} /></div></div>
      <div className="field"><span className="label">Accent colour</span>
        <div className="swatches" role="radiogroup" aria-label="Accent colour">
          {Object.entries(accents).map(([name, hue]) => (
            <button key={name} type="button" role="radio" aria-checked={accent === hue} aria-label={name} title={hue === ACCENT ? `${name}, the usual one` : name} style={{ '--hue': hue } as any} onClick={() => pick(hue)}>{accent === hue && <Check size={15} />}</button>))}
        </div>
        <input className="hue accent" type="range" min={0} max={359} value={accent} aria-label="Any accent colour" onChange={e => pick(+e.target.value, 350)} />
        <small>Blocks and groups with a colour of their own keep it.</small></div>
      <Rest />
    </section>
  )
}

function Rest() {
  const look = useSession(s => s.look), phone = usePhone(), later = useRef(0), [before, setBefore] = useState<Look | null>(null), usual = JSON.stringify(look) === JSON.stringify(LOOK)
  const set = (p: Partial<Look>, wait = 0) => { const next = { ...look, ...p }; setBefore(null); paintLook(next); clearTimeout(later.current); later.current = window.setTimeout(() => void updateMe({ look: next }), wait) }
  /** One step of three or four. Values in between, from another version, light up none. */
  const steps = (label: string, key: 'round' | 'text', options: [number, string][]) => <div className="field"><span className="label">{label}</span><Segmented label={label} value={String(look[key])} options={options.map(([n, l]) => [String(n), l])} onChange={v => set({ [key]: +v })} /></div>
  return <>
    {!phone && <div className="field"><span className="label">Background</span><Segmented label="Background" value={look.back} options={[['dots', 'Dots'], ['grid', 'Grid'], ['stars', 'Stars'], ['plain', 'Plain']]} onChange={back => set({ back })} />
      <Segmented label="More backgrounds" value={look.back} options={[['nebula', 'Nebula'], ['aurora', 'Aurora'], ['retro', 'Retro'], ['paper', 'Paper']]} onChange={back => set({ back })} /></div>}
    {!phone && <div className="field"><span className="label">Style of the blocks</span><Skins all value={look.skin} onChange={skin => set({ skin: skin ?? 'plain' })} /><small>Any block can have its own, in its settings.</small></div>}
    <div className="field"><span className="pair label">Colour of the background{look.tint && <button type="button" className="link" onClick={() => set({ tint: null })}>Usual violet</button>}</span>
      <input className="hue" type="range" min={0} max={359} value={Math.round(look.tint?.[0] ?? 297)} aria-label="Colour of the background" onChange={e => set({ tint: [+e.target.value, look.tint?.[1] ?? 1] }, 350)} />
      <small>The Palette block can take it from a picture.</small></div>
    {!phone && <label className="field"><span className="pair label">See-through blocks<output>{look.clear ? `${look.clear} %` : 'Off'}</output></span><input type="range" min={0} max={MAX_CLEAR} step={5} value={look.clear} aria-label="See-through blocks" onChange={e => set({ clear: +e.target.value }, 350)} /></label>}
    {steps('Corners', 'round', [[0.3, 'Sharp'], [1, 'Soft'], [1.5, 'Round']])}
    {steps('Text size', 'text', [[0.92, 'Small'], [1, 'Normal'], [1.12, 'Large'], [1.25, 'Larger']])}
    <Toggle label="Calmer animations" hint="Things fade in and out instead of flying and bouncing." on={look.calm} onChange={calm => set({ calm })} />
    {before ? <button type="button" className="btn" onClick={() => set(before)}>Undo</button> : !usual && <button type="button" className="btn" onClick={() => { set(LOOK); setBefore(look) }}>Back to the usual look</button>}
  </>
}
