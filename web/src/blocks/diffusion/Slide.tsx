export function Slide({ label, value, min, max, step = 1, show, onChange }: { label: string; value: number; min: number; max: number; step?: number; show?: string; onChange: (v: number) => void }) {
  return <label className="field sd-slide"><span className="pair label">{label}<output>{show ?? value}</output></span>
    <input type="range" min={min} max={max} step={step} value={value} aria-label={label} onChange={e => onChange(+e.target.value)} /></label>
}
export function Choose({ label, value, options, onChange }: { label: string; value: string; options: (string | [string, string])[]; onChange: (v: string) => void }) {
  return <label className="field"><span className="label">{label}</span><select value={value} onChange={e => onChange(e.target.value)}>{options.map(o => { const [v, text] = typeof o === 'string' ? [o, o] : o; return <option key={v} value={v}>{text}</option> })}</select></label>
}
