import { useEffect, useState } from 'react'
import { ListInput, Toggle } from '../components/ui.tsx'
import type { BlockProps } from './registry.ts'
import './small.css'

const MAX = 24
const all = (): string[] => [...Intl.supportedValuesOf('timeZone'), 'UTC']
/** Browsers still use some cities' former names. */
const RENAMED: Record<string, string> = { Calcutta: 'Kolkata', Saigon: 'Ho Chi Minh City', Katmandu: 'Kathmandu', Rangoon: 'Yangon', Kiev: 'Kyiv' }
const city = (z: string) => { const c = z.split('/').at(-1)!.replace(/_/g, ' '); return RENAMED[c] ?? c }
const timeIn = (now: Date, zone?: string) => now.toLocaleTimeString('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' })
/** Blocks from before 1.16 have one zone. */
const zonesOf = (c: Record<string, any>): string[] => c.zones ?? [c.zone ?? 'Asia/Tokyo']

/** Cities with this in their name, those starting with it first. */
function find(q: string) {
  const s = q.trim().toLowerCase().replace(/_/g, ' ')
  const rank = (z: string) => { const c = city(z).toLowerCase(), whole = z.toLowerCase().replace(/_/g, ' '); return c === s || whole === s ? 0 : c.startsWith(s) ? 1 : whole.includes(s) || c.includes(s) ? 2 : 3 }
  return s ? all().map(z => ({ z, r: rank(z) })).filter(x => x.r < 3).sort((a, b) => a.r - b.r).map(x => x.z) : []
}

function Face({ now, zone, label }: { now: Date; zone?: string; label: string }) {
  return <div className={zone ? '' : 'here-now'}><b>{timeIn(now, zone)}</b><span>{label}</span><small>{now.toLocaleDateString('en', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' })}</small></div>
}
export function View({ config }: BlockProps) {
  const [now, set] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => set(new Date()), 1000); return () => clearInterval(t) }, [])
  const zones = zonesOf(config), mine = config.mine !== false
  if (!mine && !zones.length) return <div className="state"><p className="dim">No clocks yet. Add a city in the block settings.</p></div>
  return <div className="clock">{mine && <Face now={now} label="You" />}{zones.map(z => <Face key={z} now={now} zone={z} label={city(z)} />)}</div>
}
export const Settings = ({ config, setConfig }: BlockProps) => <>
  <Toggle label="Show my own time" on={config.mine !== false} onChange={mine => setConfig({ mine })} />
  <ListInput label="Cities" items={zonesOf(config)} display={city} placeholder="Tokyo, Berlin, New York…"
    suggest={async q => find(q).slice(0, 8).map(value => ({ value, detail: timeIn(new Date(), value) }))}
    clean={raw => find(raw)[0] ?? { error: 'No city with that name. Try the largest one nearby, in English.' }}
    onChange={zones => setConfig({ zones: zones.slice(0, MAX) })} />
</>
