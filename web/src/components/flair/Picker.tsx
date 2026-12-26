/** The panel beside your own profile while you edit it: what you wear, and in which colour. */
import { useState } from 'react'
import { Ban } from 'lucide-react'
import type { Me } from '../../../../shared/types.ts'
import { readFlair, SLOTS, writeFlair, type Kind, type Slot } from '../../../../shared/flair.ts'
import { COLORS, kindsOf, useTrying, wear } from '../../state/flair.ts'
import { Avatar } from '../ui.tsx'
import Effect from './Effect.tsx'
import Frame from './Frame.tsx'
import { Styled } from './Named.tsx'
import './picker.css'

const TABS: Record<Slot, string> = { deco: 'Picture', effect: 'Effect', frame: 'Frame', name: 'Name' }
export function Picker({ me }: { me: Me }) {
  const [slot, setSlot] = useState<Slot>('deco'), trying = useTrying(s => s.on), flair = readFlair(trying ?? me.flair), worn = flair[slot], [last, setLast] = useState<string>(COLORS[0]), color = worn?.color ?? last
  const paint = (color: string) => { setLast(color); if (worn) wear(f => ({ ...f, [slot]: { ...f[slot], color } })) }
  const look = (kind: string) => slot === 'deco' ? <Avatar user={{ ...me, flair: writeFlair({ deco: { kind: kind as Kind<'deco'>, color } }) }} size={56} />
    : slot === 'effect' ? <Effect kind={kind as Kind<'effect'>} color={color} />
      : slot === 'frame' ? <span className="mini"><Frame kind={kind as Kind<'frame'>} color={color} k={.42} r={8} /></span> : <b><Styled kind={kind as Kind<'name'>} color={color} text={me.displayName} /></b>
  return (
    <div className="flair-picker" role="group" aria-label="Decorate your profile">
      <header><h3>Decorate</h3><p>Everyone sees it right away.</p>
        <div role="tablist">{SLOTS.map(s => <button key={s} type="button" role="tab" aria-selected={s === slot} className={flair[s] ? 'worn' : ''} onClick={() => setSlot(s)}>{TABS[s]}</button>)}</div></header>
      <div className={`tiles of-${slot}`} role="radiogroup" aria-label={TABS[slot]} key={slot}>
        {kindsOf(slot).map(([kind, name]) => <button key={kind} type="button" role="radio" aria-checked={worn?.kind === kind} data-kind={kind} onClick={() => wear(f => ({ ...f, [slot]: { kind, color } }))}><span className="show">{look(kind)}</span><small>{name}</small></button>)}
        <button type="button" role="radio" aria-checked={!worn} data-kind="none" onClick={() => wear(({ [slot]: _, ...rest }) => rest)}><span className="show"><Ban size={20} /></span><small>None</small></button>
      </div>
      <footer><span className="label">Colour</span>
        <div className="hues">{COLORS.map(c => <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={c === color} style={{ '--c': c } as object} onClick={() => paint(c)} />)}
          <label className={COLORS.includes(color) ? '' : 'own'} title="Any other colour" style={{ '--c': color } as object}><input type="color" aria-label="Any other colour" value={color} onChange={e => paint(e.target.value)} /></label></div>
        {Object.keys(flair).length > 1 && <button type="button" className="btn" onClick={() => wear(f => Object.fromEntries(SLOTS.flatMap(s => (f[s] ? [[s, { ...f[s], color }]] : []))))}>Use it for everything</button>}</footer>
    </div>
  )
}
