/** When a message was sent: the time beside it, a card with all of it, and the line between two days. */
import { hinting } from '../../components/Hint.tsx'
import { useNow } from '../../lib/time.ts'
import './when.css'

const DAY = 86_400_000
const hm = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
/** The same for two moments of one day. */
export const dayOf = (t: number) => new Date(t).toDateString()
const named = (t: number, now: number) => (dayOf(t) === dayOf(now) ? 'Today' : dayOf(t) === dayOf(now - DAY) ? 'Yesterday' : null)
const date = (t: number, now: number) => new Date(t).toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric', ...(new Date(t).getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' }) })

function ago(t: number, now: number) {
  const m = Math.round((now - t) / 60_000), [n, unit] = m < 60 ? [m, 'minute'] : m < 1440 ? [Math.round(m / 60), 'hour'] : [Math.round(m / 1440), 'day']
  return m < 1 ? 'Just now' : `${n} ${unit}${n === 1 ? '' : 's'} ago`
}

export const Clock = ({ t }: { t: number }) => <time className="clock-time" dateTime={new Date(t).toISOString()} {...hinting(() => <When t={t} />)}>{hm(t)}</time>

/** A planet stands where the hour hand would, and its moon where the minute hand would. */
function Orbit({ t }: { t: number }) {
  const d = new Date(t), m = d.getMinutes() / 60, h = ((d.getHours() % 12) + m) / 12, at = (part: number, r: number) => ({ cx: 20 + Math.sin(part * 2 * Math.PI) * r, cy: 20 - Math.cos(part * 2 * Math.PI) * r })
  return <svg className="orbit-dial" viewBox="0 0 40 40" width={40} height={40} aria-hidden><circle cx={20} cy={20} r={17} /><circle cx={20} cy={20} r={10} /><circle className="hole" cx={20} cy={20} r={4.5} /><circle className="moon" {...at(m, 17)} r={2.3} /><circle className="planet" {...at(h, 10)} r={3.4} /></svg>
}
function When({ t }: { t: number }) {
  const now = useNow()
  return <div className="when"><Orbit t={t} /><span><b>{hm(t)}</b><small>{date(t, now)}</small><small>{ago(t, now)}</small></span></div>
}
/** Today and yesterday go by their names, also when midnight passes while it's open. */
export function Day({ t }: { t: number }) {
  const now = useNow()
  return <p className="day" role="separator"><span><i />{named(t, now) ?? date(t, now)}</span></p>
}
