/** How VoidSync looks for you: dark or light, and the accent colour of everything that hasn't one of its own. */
import { useRef } from 'react'
import { Check, Moon, Sun } from 'lucide-react'
import { ACCENT } from '../../../shared/types.ts'
import { paintAccent, toggleTheme, updateMe, useSession } from '../state/session.ts'
import { accents } from './BlockFrame.tsx'
import { Segmented } from './ui.tsx'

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
    </section>
  )
}
