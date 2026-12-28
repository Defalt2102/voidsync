/** "When this happens, do that", and buttons of one's own. */
import { useState } from 'react'
import { Crosshair, Plus } from 'lucide-react'
import { DEEDS, PAGES, type Change, type Deed, type Trigger } from '../../../shared/suite.ts'
import { blockOrder, meta } from '../blocks/meta.ts'
import { Segmented, Toggle } from '../components/ui.tsx'
import { comboOf } from '../lib/capture/keys.ts'
import { edit, newChange, useSuite } from '../state/suite.ts'
import { toast } from '../state/ui.ts'
import { Row } from './Changes.tsx'
import { usePick } from './Element.tsx'
import { Pick } from './fields.tsx'
import { one, sampleOf } from './pick.ts'

const NAMES: Record<string, string> = { looks: 'Appearance', connections: 'Connections', app: 'VoidSync as an app', notifications: 'Notifications', privacy: 'Privacy and content', account: 'Account' }
/** Picks one element for a field, and leaves the one on the first page alone. */
const ask = (then: (at: string, el: HTMLElement) => void) => usePick.setState({ picking: el => then(one(el), el) })
function Does({ value, onChange }: { value: Deed; onChange: (d: Deed) => void }) {
  const needs = DEEDS.find(d => d.id === value.id)!.with
  return <>
    <Pick label="Do this" value={value.id} options={DEEDS.map(d => [d.id, d.name])} onChange={id => onChange({ id: id!, ...({ block: { with: 'note' }, page: { with: 'looks' } } as Record<string, object>)[DEEDS.find(d => d.id === id)!.with ?? ''] })} />
    {needs === 'block' && <Pick label="Which block" value={value.with ?? ''} options={blockOrder.map(t => [t, meta[t].name])} onChange={v => onChange({ ...value, with: v! })} />}
    {needs === 'page' && <Pick label="Which page" value={value.with ?? ''} options={PAGES.map(p => [p, NAMES[p]])} onChange={v => onChange({ ...value, with: v! })} />}
    {needs === 'text' && <label className="ds-field"><span>Message</span><input maxLength={200} value={value.with ?? ''} onChange={e => onChange({ ...value, with: e.target.value })} /></label>}
    {needs === 'element' && <button type="button" className="btn wide" onClick={() => ask(at => onChange({ ...value, with: at }))}><Crosshair size={15} />{value.with ? <code>{value.with}</code> : 'Pick what to show or hide'}</button>}
  </>
}

const EVENTS = [['click', 'Click'], ['dblclick', 'Double-click'], ['contextmenu', 'Right-click'], ['hover', 'Pointing at it'], ['key', 'A key'], ['start', 'VoidSync opens']] as [Trigger['on'], string][]
export function Rules() {
  const [what, setWhat] = useState<'rule' | 'add'>('rule'), changes = useSuite(s => s.changes), here = changes.filter(c => c.kind === 'rule' || c.kind === 'add'), picked = usePick.getState().el
  // What was picked on the first page is probably what it's about.
  const [on, setOn] = useState<Trigger['on']>('click'), [at, setAt] = useState<{ at: string; el: HTMLElement } | null>(() => (picked?.isConnected ? { at: one(picked), el: picked } : null)), [key, setKey] = useState(''), [deed, setDeed] = useState<Deed>({ id: 'open', with: 'note' }), [instead, setInstead] = useState(true)
  const [label, setLabel] = useState(''), [place, setPlace] = useState<'start' | 'end'>('end'), [look, setLook] = useState<'main' | 'plain' | 'quiet'>('plain')
  const done = !DEEDS.find(d => d.id === deed.id)!.with || !!deed.with?.trim(), whole = done && (what === 'add' ? !!at && !!label.trim() : on === 'start' || (on === 'key' ? !!key : !!at))
  const make = () => {
    const c: Change = what === 'add' ? { id: newChange(), kind: 'add', into: at!.at, place, label: label.trim(), look, do: deed, sample: sampleOf(at!.el) }
      : { id: newChange(), kind: 'rule', trigger: on === 'start' ? { on } : on === 'key' ? { on, key } : { on, at: at!.at }, do: deed, ...(instead && !['hover', 'start'].includes(on) && { instead: true }), ...(on !== 'key' && on !== 'start' && { sample: sampleOf(at!.el) }) }
    edit(l => [...l, c]); setLabel(''); toast('It’s on. Try it.')
  }
  return <>
    <Segmented label="What" value={what} options={[['rule', 'When… then…'], ['add', 'A new button']]} onChange={setWhat} />
    {what === 'rule' && <Pick label="When" value={on} options={EVENTS} onChange={v => setOn(v as Trigger['on'])} />}
    {(what === 'add' || (on !== 'key' && on !== 'start')) && <button type="button" className="btn wide" onClick={() => ask((at, el) => setAt({ at, el }))}><Crosshair size={15} />{at ? <code>{at.at}</code> : what === 'add' ? 'Pick where it goes in' : 'Pick what it’s about'}</button>}
    {what === 'rule' && on === 'key' && <input readOnly placeholder="Click here and press the keys" aria-label="Keys" value={key} onKeyDown={e => { if (e.key === 'Tab') return; e.preventDefault(); e.stopPropagation(); const c = comboOf(e.nativeEvent); if (c) setKey(c) }} />}
    {what === 'add' && <><label className="ds-field"><span>What it says</span><input maxLength={60} value={label} onChange={e => setLabel(e.target.value)} /></label><Segmented label="Place" value={place} options={[['start', 'First'], ['end', 'Last']]} onChange={setPlace} /><Segmented label="Look" value={look} options={[['main', 'Strong'], ['plain', 'Normal'], ['quiet', 'Quiet']]} onChange={setLook} /></>}
    <Does value={deed} onChange={setDeed} />
    {what === 'rule' && !['hover', 'start'].includes(on) && <Toggle label="Instead of what usually happens" on={instead} onChange={setInstead} />}
    <button type="button" className="btn primary wide" disabled={!whole} onClick={make}><Plus size={16} />{what === 'add' ? 'Add the button' : 'Add the rule'}</button>
    {here.length > 0 && <section><h3>Yours</h3><ul className="ds-list">{here.map(c => <Row key={c.id} c={c} />)}</ul></section>}
  </>
}
