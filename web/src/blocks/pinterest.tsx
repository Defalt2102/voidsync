/** Pinterest: the pins of public boards and profiles, on a wall. Adding one takes a name or a link, nothing else. What Pinterest gives: sources/pinterest.ts. */
import { useState, type FormEvent } from 'react'
import { Check, Pin, X } from 'lucide-react'
import { pasted } from '../../../shared/pinterest.ts'
import type { Art } from '../../../shared/types.ts'
import type { Found } from '../../../sources/pinterest.ts'
import { IconButton, Segmented } from '../components/ui.tsx'
import { errorText, get } from '../lib/api.ts'
import { boardOfPin, pinboard } from '../lib/feeds.ts'
import { address, useFeed } from '../lib/useFeed.ts'
import { ArtWall, sizes } from './ArtWall.tsx'
import { FeedShell } from './FeedShell.tsx'
import type { BlockProps } from './registry.ts'
import './pinterest.css'

interface From { place: string; name: string }
const MOST = 20
const keyOf = (a: Art) => a.key
const fromOf = (config: Record<string, any>): From[] => (Array.isArray(config.from) ? config.from : [])
const more = (from: From[], add: From[]) => [...from, ...add.filter(a => !from.some(f => f.place.toLowerCase() === a.place.toLowerCase()))].slice(0, MOST)

export function View({ config, setConfig }: BlockProps) {
  const from = fromOf(config)
  if (!from.length) return <div className="pinterest scroll"><Add first onAdd={add => setConfig({ from: more([], add) })} /></div>
  return <Wall from={from} size={config.size} />
}
function Wall({ from, size }: { from: From[]; size: 's' | 'm' | 'l' }) {
  const [picked, pick] = useState(''), one = from.some(f => f.place === picked) ? picked : ''
  const feed = useFeed<Art>(address('pinterest', { q: one ? [one] : from.map(f => f.place) }), keyOf)
  return (
    <div className="pinterest wide">
      {from.length > 1 && <div className="tabs" role="tablist">
        <button role="tab" aria-selected={!one} onClick={() => pick('')}>All</button>
        {from.map(f => <button key={f.place} role="tab" aria-selected={f.place === one} title={f.place} onClick={() => pick(f.place)}>{f.name}</button>)}
      </div>}
      <div className="rest"><FeedShell feed={feed} tall empty={<><p>There are no pins here yet.</p><p className="dim">New ones show up by themselves.</p></>}>
        <ArtWall items={feed.items} size={size} scroller={feed.scroller} />
      </FeedShell></div>
    </div>
  )
}

/** A name or link first, then which of the boards. A board's own link skips that. */
function Add({ first, onAdd }: { first?: boolean; onAdd: (from: From[]) => void }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [found, setFound] = useState<Found | null>(null), [chosen, choose] = useState<string[]>([])
  async function look(raw: string) {
    const it = pasted(raw)
    if (!it) return setError(raw.trim() ? 'That isn’t a name, board or profile on Pinterest.' : 'Type your name on Pinterest, or paste a link.')
    setBusy(true); setError('')
    try {
      // The app shares short links. Where they lead is mostly a board, a profile or a pin.
      const to = 'short' in it ? pasted((await get<{ url: string }>(`/pinterest/link/${it.short}`)).url) : it
      if (!to || 'short' in to) throw new Error('This link doesn’t lead to a board or profile.')
      const f = await pinboard('pin' in to ? await boardOfPin(to.pin) : to.place)
      if (f.place.includes('/')) { onAdd([{ place: f.place, name: f.name }]); setText('') }
      else if (!f.pins) setError(`${f.name} has no pins that everyone can see.`)
      else { setFound(f); choose([f.place]) }
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  if (found) {
    const all = [{ place: found.place, name: `Everything from ${found.name}`, cover: '' }, ...found.boards]
    // Everything has the boards in it already.
    const toggle = (place: string) => choose(place === found.place ? [place] : (c => (c.length ? c : [found.place]))(chosen.includes(place) ? chosen.filter(p => p !== place) : [...chosen.filter(p => p !== found.place), place].slice(-MOST)))
    return <div className="pin-add">
      <h3>What should be here?</h3>
      <div className="pin-boards">{all.map(b => { const on = chosen.includes(b.place); return (
        <button key={b.place} type="button" aria-pressed={on} onClick={() => toggle(b.place)}>{b.cover ? <img src={b.cover} alt="" referrerPolicy="no-referrer" /> : <i><Pin size={18} /></i>}<b>{b.name}</b>{on && <Check size={17} />}</button>) })}</div>
      <p className="dim">These are the boards with the latest pins. For another one, go back and paste its link.</p>
      <div className="row"><button type="button" className="btn" onClick={() => setFound(null)}>Back</button>
        <button type="button" className="btn primary" onClick={() => { onAdd(chosen.map(p => ({ place: p, name: p === found.place ? found.name : all.find(b => b.place === p)!.name }))); setFound(null); setText('') }}>{first ? 'Show them' : 'Add'}</button></div>
    </div>
  }
  return <form className="pin-add" onSubmit={(e: FormEvent) => { e.preventDefault(); void look(text) }}>
    {first && <><Pin size={30} /><h3>Whose pins?</h3><p className="dim">Type your name on Pinterest, or paste the link of any board, profile or pin. No sign-in needed.</p></>}
    <input value={text} maxLength={500} placeholder="Name or link" aria-label="Name or link on Pinterest" autoCapitalize="none" spellCheck={false} disabled={busy}
      onChange={e => { setText(e.target.value); setError('') }}
      // Pasting a link says it all.
      onPaste={e => { const t = e.clipboardData.getData('text'), it = !text && pasted(t); if (it && /[./]/.test(t)) { e.preventDefault(); setText(t.trim().slice(0, 500)); void look(t) } }} />
    {error && <p className="error" role="alert">{error}</p>}
    <button className={first ? 'btn primary' : 'btn'} disabled={busy}>{busy ? 'Looking…' : first ? 'Show pins' : 'Add'}</button>
    {first && <p className="dim">Your name is in the address of <a href="https://www.pinterest.com/me/" target="_blank" rel="noreferrer">your profile</a>, after pinterest.com/. Secret boards stay secret, so they can’t be shown.</p>}
  </form>
}

export function Settings({ config, setConfig }: BlockProps) {
  const from = fromOf(config)
  return <>
    <div className="field"><span className="label">Boards and profiles</span>
      {from.length > 0 && <ul className="pin-list">{from.map(f => <li key={f.place}><span><b>{f.name}</b><small>{f.place.includes('/') ? f.place : 'All public pins'}</small></span>
        <IconButton label={`Remove ${f.name}`} onClick={() => setConfig({ from: from.filter(x => x !== f) })}><X size={15} /></IconButton></li>)}</ul>}
      {from.length < MOST ? <Add onAdd={add => setConfig({ from: more(from, add) })} /> : <small>One block holds up to {MOST}.</small>}</div>
    <div className="field"><span className="label">Image size</span><Segmented label="Image size" value={config.size} options={sizes} onChange={size => setConfig({ size })} /></div>
  </>
}
