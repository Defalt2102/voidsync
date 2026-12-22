import { useState } from 'react'
import { Toggle } from './ui.tsx'

/** A switch for explicit works. Turning it on asks for the age first. */
export function AdultToggle({ label, hint, yes, on, onChange }: { label: string; hint: string; yes: string; on: boolean; onChange: (on: boolean) => void }) {
  const [asking, setAsking] = useState(false)
  return <>
    <Toggle label={label} hint={hint} on={on} onChange={on => (on ? setAsking(true) : onChange(false))} />
    {asking && !on && (
      <div className="field" role="alert"><span>Are you 18 or older?</span>
        <div className="row"><button className="btn primary" onClick={() => { setAsking(false); onChange(true) }}>{yes}</button><button className="btn" onClick={() => setAsking(false)}>No</button></div></div>
    )}
  </>
}
