/** The popup for the version that brought decorations: your own profile, trying on one whole look after another. Between them, the looks show everything there is. */
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowRight, Palette, Sparkles, X } from 'lucide-react'
import { writeFlair, type Flair, type Kind } from '../../../../shared/flair.ts'
import { calm } from '../../lib/calm.ts'
import { tones } from '../../lib/flair.ts'
import { useOverlay } from '../../lib/overlay.ts'
import { COLORS, wear } from '../../state/flair.ts'
import { useSession } from '../../state/session.ts'
import { showProfile } from '../FullProfile.tsx'
import { Avatar, bannerStyle, IconButton, modes } from '../ui.tsx'
import Effect from './Effect.tsx'
import Frame from './Frame.tsx'
import { Styled } from './Named.tsx'
import './debut.css'

const look = (title: string, color: string, deco: Kind<'deco'>, effect: Kind<'effect'>, frame: Kind<'frame'>, name: Kind<'name'>) => ({ title, color, deco, effect, frame, name })
const LOOKS = [
  look('Singularity', '#a06cff', 'horizon', 'collapse', 'comet', 'eclipse'),
  look('Voidfire', '#ff5a4d', 'flames', 'rift', 'plasma', 'neon'),
  look('Familiar', '#3fd8e0', 'voidling', 'tendrils', 'static', 'echo'),
  look('Moonrise', '#5b8cff', 'moons', 'meteors', 'constellation', 'stardust'),
  look('Prism', '#d65cff', 'shards', 'warp', 'crystal', 'nebula'),
]
/** A little longer than the longest effect plays. */
const TURN = 6300
export default function Debut({ onClose, onNotes }: { onClose: () => void; onNotes: () => void }) {
  const me = useSession(s => s.me!), dialog = useRef<HTMLDialogElement>(null), stage = useRef<HTMLDivElement>(null)
  // `held`: they chose one themselves, so it stays.
  const [at, setAt] = useState(0), [own, setOwn] = useState<string | null>(null), [held, hold] = useState(false), now = LOOKS[at], color = own ?? now.color
  useOverlay(dialog, true, onClose)
  useEffect(() => { if (held || calm()) return; const t = setTimeout(() => setAt(i => (i + 1) % LOOKS.length), TURN); return () => clearTimeout(t) }, [at, held])
  const flair = (l: typeof now, color: string): Flair => ({ deco: { kind: l.deco, color }, effect: { kind: l.effect, color }, frame: { kind: l.frame, color }, name: { kind: l.name, color } })
  const go = (f?: Flair) => { if (f) wear(() => f); onClose(); showProfile(useSession.getState().me!, true) }
  // The card leans towards the pointer, written straight to the page.
  const lean = (x: number, y: number) => { if (!calm()) { stage.current!.style.setProperty('--rx', `${(-y * 9).toFixed(2)}deg`); stage.current!.style.setProperty('--ry', `${(x * 13).toFixed(2)}deg`) } }
  return (
    <dialog ref={dialog} className="debut" tabIndex={-1} data-first aria-labelledby="debut" style={tones(color) as CSSProperties} onCancel={e => { e.preventDefault(); onClose() }}
      onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(); lean((e.clientX - r.left) / r.width - .5, (e.clientY - r.top) / r.height - .5) }} onPointerLeave={() => lean(0, 0)}>
      <div className="db-sky" aria-hidden><i key={color} /><Effect key={`${at}${color}`} kind={now.effect} color={color} /></div>
      <IconButton className="db-close" label="Close" onClick={onClose}><X size={20} /></IconButton>
      <div className="db-in">
        <div className="db-say">
          <span className="db-new"><Sparkles size={14} />New in VoidSync</span>
          <h2 id="debut">Let the void dress you up</h2>
          <p>Decorations for your picture, effects, frames and styles for your name. All of them move, in any colour you like, and your friends see them live.</p>
          <div className="db-looks" role="radiogroup" aria-label="Looks">{LOOKS.map((l, i) => <button key={l.title} type="button" role="radio" aria-checked={i === at} onClick={() => { setAt(i); hold(true) }}>
            <Avatar user={{ ...me, flair: writeFlair({ deco: { kind: l.deco, color: own ?? l.color } }) }} size={42} /><small>{l.title}</small>{i === at && !held && <i style={{ animationDuration: `${TURN}ms` }} />}</button>)}</div>
          <div className="db-hues" role="group" aria-label="Colour">{COLORS.map(c => <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={c === color} style={{ '--c': c } as CSSProperties} onClick={() => { setOwn(c); hold(true) }} />)}
            <label title="Any other colour"><input type="color" aria-label="Any other colour" value={color} onChange={e => { setOwn(e.target.value); hold(true) }} /></label></div>
          <div className="db-go"><button type="button" className="btn primary" onClick={() => go(flair(now, color))}>Wear this look<ArrowRight size={17} /></button><button type="button" className="btn" onClick={() => go()}><Palette size={16} />Mix my own</button></div>
          <button type="button" className="db-more" onClick={onNotes}>See what else is new</button>
        </div>
        <div className="db-stage" ref={stage}><div className="db-lean"><div className="db-card" key={at}>
          <div className="db-top" style={{ '--h': me.hue, ...bannerStyle(me) } as CSSProperties} />
          <Avatar user={{ ...me, flair: writeFlair({ deco: { kind: now.deco, color } }) }} online size={124} />
          <b className="db-name"><Styled kind={now.name} color={color} text={me.displayName} /></b><span className="db-at">@{me.username}</span>
          <p className="db-now"><i />{me.status || modes[me.mode]}</p>
          <Frame kind={now.frame} color={color} k={.85} r={22} />
        </div></div></div>
      </div>
    </dialog>
  )
}
