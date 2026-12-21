import { useEffect, useState } from 'react'
import type { BlockProps } from './registry.ts'
import './small.css'

const zones = ['Asia/Tokyo', 'America/Los_Angeles', 'America/New_York', 'Europe/London', 'Europe/Berlin', 'Asia/Jakarta', 'Asia/Seoul', 'Australia/Sydney', 'UTC']
const city = (z: string) => z.split('/').at(-1)!.replace(/_/g, ' ')

function Face({ now, zone, label }: { now: Date; zone?: string; label: string }) {
  const time = now.toLocaleTimeString('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' })
  return <div><b>{time}</b><span>{label}</span><small>{now.toLocaleDateString('en', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' })}</small></div>
}
export function View({ config }: BlockProps) {
  const [now, set] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => set(new Date()), 1000); return () => clearInterval(t) }, [])
  return <div className="clock"><Face now={now} label="You" /><Face now={now} zone={config.zone} label={city(config.zone)} /></div>
}
export const Settings = ({ config, setConfig }: BlockProps) => (
  <label className="field"><span className="label">Second clock</span>
    <select value={config.zone} onChange={e => setConfig({ zone: e.target.value })}>{zones.map(z => <option key={z} value={z}>{city(z)}</option>)}</select></label>
)
