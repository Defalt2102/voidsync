/** Counts down to something, alone or with friends. */
import { useEffect, useRef, useState } from 'react'
import { Bell, BellOff, CalendarClock, Hourglass } from 'lucide-react'
import type { Countdown } from '../../../shared/types.ts'
import { Head, Manage, Share, Start, type Kit } from '../components/Joint.tsx'
import { IconButton, Segmented, Toggle } from '../components/ui.tsx'
import { nextOf, parts } from '../lib/countdown.ts'
import { copyItem, offer, shareItem } from '../lib/menu.ts'
import { AHEAD, readyToRemind } from '../lib/reminders.ts'
import { countdowns } from '../state/joints.ts'
import type { BlockProps } from './registry.ts'
import './countdown.css'

const kit: Kit<Countdown> = {
  noun: 'countdown', path: 'countdowns', example: 'Next concert, a birthday…', icon: Hourglass, create: countdowns.create, join: countdowns.join, outgoing: countdown => ({ countdown }),
  detail: c => { const at = nextOf(c); return at ? new Date(at).toLocaleDateString('en', { month: 'short', day: 'numeric' }) : '' },
}
/** Every second while on screen. */
export function useTick() { const [now, set] = useState(Date.now); useEffect(() => { const t = setInterval(() => set(Date.now()), 1000); return () => clearInterval(t) }, []); return now }

export function View({ config, setConfig }: BlockProps) {
  const it = countdowns.use(s => s.all[config.id]), all = countdowns.use(s => s.all), loaded = countdowns.use(s => s.loaded)
  useEffect(countdowns.need, [])
  if (!loaded) return null
  if (it) return <Running key={it.id} it={it} config={config} setConfig={setConfig} />
  return <div className="scroll pad"><Start kit={kit} mine={all} gone={!!config.id} onPick={id => setConfig({ id })} /></div>
}
function Running({ it, config, setConfig }: { it: Countdown } & Pick<BlockProps, 'config' | 'setConfig'>) {
  const [share, setShare] = useState(false), [editing, setEditing] = useState(false), now = useTick(), at = nextOf(it, now), over = !!at && now >= at
  const p = at ? parts(at - now) : null, was = useRef(over), box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (over && !was.current) box.current?.animate([{ transform: 'scale(.8)' }, { transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.2,1.2,.3,1)' })
    was.current = over
  }, [over])
  const bell = config.remind !== undefined && config.remind !== 'off'
  const remind = () => { if (bell) setConfig({ remind: 'off' }); else if (readyToRemind()) setConfig({ remind: '10' }) }
  return (
    <div className="joint countdown" onContextMenu={e => offer(e, [{ label: 'Change the time', icon: CalendarClock, run: () => setEditing(true) }, shareItem({ attachment: { countdown: it.id } }), copyItem('Copy code', it.code)])}>
      <Head kit={kit} it={it} share={share} onShare={setShare}>{at && !over && <IconButton label={bell ? 'Don’t remind me' : 'Remind me'} aria-pressed={bell} onClick={remind}>{bell ? <Bell size={16} fill="currentColor" /> : <Bell size={16} />}</IconButton>}</Head>
      {share && <Share kit={kit} it={it} />}
      {!at || editing ? <When it={it} onDone={() => setEditing(false)} /> : (
        <div className={`left ${over ? 'over' : ''}`} ref={box}>
          {over ? <strong>It’s time</strong> : <div className="units" role="timer">{([['days', p!.days], ['hours', p!.hours], ['min', p!.minutes], ['sec', p!.seconds]] as const).filter(([k, n]) => k !== 'days' || n > 0).map(([k, n]) => <span key={k}><b>{k === 'days' ? n : String(n).padStart(2, '0')}</b><small>{k === 'days' && n === 1 ? 'day' : k}</small></span>)}</div>}
          <button type="button" className="date" title="Change the time" onClick={() => setEditing(true)}>{new Date(at).toLocaleString('en', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}</button>
        </div>)}
    </div>
  )
}
const local = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
function When({ it, onDone }: { it: Countdown; onDone: () => void }) {
  const [text, setText] = useState(() => local(it.at ?? Math.ceil((Date.now() + 86_400_000) / 3600_000) * 3600_000)), [yearly, setYearly] = useState(it.yearly), at = new Date(text).getTime()
  return (
    <form className="when" onSubmit={async e => { e.preventDefault(); if (at >= 0 && await countdowns.call('PUT', `${it.id}/when`, { at, yearly })) onDone() }}>
      <label className="field"><span className="label">When is it?</span><input type="datetime-local" autoFocus required max="9999-12-31T23:59" value={text} onChange={e => setText(e.target.value)} /></label>
      <Toggle label="Every year" hint="For birthdays and anniversaries." on={yearly} onChange={setYearly} />
      <div className="row"><button className="btn primary" disabled={!(at >= 0)}>Start</button>{it.at && <button type="button" className="btn" onClick={onDone}>Cancel</button>}</div>
    </form>
  )
}
export function Settings({ block, config, setConfig }: BlockProps) {
  const all = countdowns.use(s => s.all)
  return <>
    {all[config.id] && <div className="field"><span className="label">{config.remind && config.remind !== 'off' ? <Bell size={14} /> : <BellOff size={14} />} Remind me before</span>
      <Segmented label={`Remind ${block.id}`} value={String(config.remind ?? 'off')} onChange={remind => { if (remind === 'off' || readyToRemind()) setConfig({ remind }) }} options={[['off', 'Off'], ...AHEAD.map(([v, l]): [string, string] => [v, v === '0' ? 'On time' : l.replace(' minutes', ' min')])]} />
      <small>Your companion shows the reminder, also while VoidSync is closed.</small></div>}
    <Manage kit={kit} mine={all} id={config.id} onPick={id => setConfig({ id })} />
  </>
}
