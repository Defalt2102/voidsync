/** The small pieces every page of the suite is made of. */
import { useId } from 'react'
import { RotateCcw } from 'lucide-react'

const Reset = ({ own, onReset }: { own?: boolean; onReset?: () => void }) => (own && onReset ? <button type="button" className="ds-reset" aria-label="Back to how it was" title="Back to how it was" onClick={onReset}><RotateCcw size={13} /></button> : <i />)
export function Num({ label, hint, value, min, max, step = 1, unit = '', own, onChange, onReset }: { label: string; hint?: string; value: number; min: number; max: number; step?: number; unit?: string; own?: boolean; onChange: (v: number) => void; onReset?: () => void }) {
  const id = useId(), put = (s: string) => { const v = parseFloat(s); if (Number.isFinite(v)) onChange(v) }
  return <div className={`ds-num ${own ? 'own' : ''}`}><label htmlFor={id}>{label}{hint && <small>{hint}</small>}</label><Reset own={own} onReset={onReset} />
    <input id={id} type="range" min={min} max={max} step={step} value={Math.min(max, Math.max(min, value))} onChange={e => put(e.target.value)} /><span><input type="number" aria-label={label} step={step} value={value} onChange={e => put(e.target.value)} />{unit}</span></div>
}
export const Pick = ({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string | null) => void }) => (
  <label className="ds-pick"><span>{label}</span><select value={value} onChange={e => onChange(e.target.value || null)}>{options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}{!options.some(o => o[0] === value) && <option value={value}>{value}</option>}</select></label>
)
const ink = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
/** Whatever the browser calls a colour, as the picker wants it. */
export function hex(colour: string, by: Element = document.documentElement) {
  const m = /^var\((--[\w-]+)\)$/.exec(colour)
  ink.clearRect(0, 0, 1, 1); ink.fillStyle = '#000'; ink.fillStyle = m ? getComputedStyle(by).getPropertyValue(m[1]).trim() : colour; ink.fillRect(0, 0, 1, 1)
  return `#${[...ink.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(n => n.toString(16).padStart(2, '0')).join('')}`
}
const THEME = [['accent', 'Accent'], ['ink', 'Text'], ['dim', 'Quiet text'], ['line', 'Lines'], ['raised', 'Raised'], ['surface', 'Blocks'], ['void', 'Background'], ['ember', 'Ember']]
export function Colour({ label, value, own, clear, onChange }: { label: string; value: string; own?: boolean; clear?: boolean; onChange: (v: string | null) => void }) {
  return <div className={`ds-colour ${own ? 'own' : ''}`}><span>{label}</span><Reset own={own} onReset={() => onChange(null)} /><input type="color" aria-label={label} value={hex(value)} onChange={e => onChange(e.target.value)} />
    <div>{THEME.map(([v, name]) => <button key={v} type="button" title={`${name}, follows the theme`} aria-label={`${label}: ${name}`} aria-pressed={value === `var(--${v})`} style={{ background: `var(--${v})` }} onClick={() => onChange(`var(--${v})`)} />)}{clear && <button type="button" className="none" title="Nothing" aria-label={`${label}: nothing`} aria-pressed={value === 'transparent'} onClick={() => onChange('transparent')} />}</div></div>
}
