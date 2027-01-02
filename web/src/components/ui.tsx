import { lazy, Suspense, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { X } from 'lucide-react'
import type { Mode, User } from '../../../shared/types.ts'
import { readFlair } from '../../../shared/flair.ts'
import { part } from '../lib/fresh.ts'

export const spring = { type: 'spring', stiffness: 420, damping: 32 } as const

export function IconButton({ label, children, className = '', ...rest }: { label: string; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} {...rest}>{children}</button>
}

export const modes: Record<Mode, string> = { on: 'Online', away: 'Away', dnd: 'Do not disturb' }
const Deco = lazy(() => part(() => import('./flair/Deco.tsx')))
export function Avatar({ user, online, size = 34 }: { user: Pick<User, 'displayName' | 'hue' | 'avatar'> & { mode?: Mode; flair?: string; focus?: User['focus'] }; online?: boolean; size?: number }) {
  // On tiny ones it would only be a smudge.
  const deco = user.flair && size >= 24 ? readFlair(user.flair).deco : undefined
  return (
    <span className={deco ? 'avatar decked' : 'avatar'} style={{ '--h': user.hue, width: size, height: size, fontSize: size * 0.42 } as any} aria-hidden>
      {[...user.displayName][0]?.toUpperCase()}
      {user.avatar && <img src={user.avatar} alt="" draggable={false} />}
      {deco && <Suspense fallback={null}><Deco {...deco} /></Suspense>}
      {/* Also while they're away from VoidSync, as that's what many do to focus. */}
      {online !== undefined && <i className={user.focus ? 'focus' : online ? `on ${user.mode ?? ''}` : ''} />}
    </span>
  )
}

/** Goes with the class `bannered`. */
export const bannerStyle = (u?: Pick<User, 'banner'>): any => (u?.banner ? { '--banner': u.banner.startsWith('#') ? `linear-gradient(${u.banner}, ${u.banner})` : `url("${u.banner}")` } : undefined)

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, ReactNode][]; onChange: (v: T) => void }) {
  // Of its own, as several blocks may show the same choice.
  const id = useId()
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}>
          {v === value && <motion.span layoutId={`seg-${id}`} layoutDependency={value} className="seg-thumb" transition={spring} />}
          <span>{text}</span>
        </button>
      ))}
    </div>
  )
}

export function Toggle({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" className="toggle" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span>{label}{hint && <small>{hint}</small>}</span><i />
    </button>
  )
}

export interface Suggestion { value: string; detail?: string }

/** A list you type into. `clean` turns raw input into an entry, or explains why it can't. */
/** What was entered, each with a way to take it out. */
export const Chips = ({ items, display = v => v, onChange }: { items: string[]; display?: (v: string) => string; onChange: (items: string[]) => void }) => (
  <ul className="chips">
    {items.map(v => (
      <motion.li key={v} layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring}>
        {display(v)}<button type="button" aria-label={`Remove ${display(v)}`} onClick={() => onChange(items.filter(x => x !== v))}><X size={13} /></button>
      </motion.li>
    ))}
  </ul>
)
export function ListInput({ label, items, placeholder, hint, clean, suggest, display = v => v, onChange }: {
  label: string; items: string[]; placeholder: string; hint?: string
  clean?: (raw: string) => string | { error: string }
  suggest?: (q: string) => Promise<Suggestion[]>
  display?: (v: string) => string
  onChange: (items: string[]) => void
}) {
  const [error, setError] = useState('')
  const add = (raw: string) => {
    const v = clean ? clean(raw) : raw.trim()
    if (typeof v !== 'string') { setError(v.error); return false }
    if (v && !items.includes(v)) onChange([...items, v])
    return true
  }
  return (
    <div className="field">
      <span className="label">{label}</span>
      <SuggestInput label={label} placeholder={placeholder} suggest={suggest} onAdd={add} onType={() => setError('')} />
      {error ? <p className="error" role="alert">{error}</p> : hint && <small>{hint}</small>}
      {items.length > 0 && <Chips items={items} display={display} onChange={onChange} />}
    </div>
  )
}

/** Text input with optional live suggestions. onAdd returns true once the entry was taken. */
export function SuggestInput({ label, placeholder, suggest, onAdd, onType, busy, keep }: {
  label: string; placeholder: string; suggest?: (q: string) => Promise<Suggestion[]>
  onAdd: (raw: string, was?: string) => boolean | Promise<boolean>; onType?: () => void; busy?: boolean
  /** What was entered stays, all of it chosen: typing begins something new, changing it changes what was entered. `onAdd` then hears what it was before. */ keep?: boolean
}) {
  const [text, setText] = useState(''), field = useRef<HTMLInputElement>(null), was = useRef('')
  const [hits, setHits] = useState<Suggestion[]>([])
  const [active, setActive] = useState(-1)
  const [latest] = useState({ n: 0, timer: 0 })

  const close = () => { latest.n++; clearTimeout(latest.timer); setHits([]); setActive(-1) }
  const type = (v: string) => {
    // Typed over everything, or emptied: something new.
    if (v.length < 2) was.current = ''
    setText(v); onType?.(); setActive(-1)
    clearTimeout(latest.timer)
    const mine = ++latest.n
    if (!suggest || v.trim().length < 2) return setHits([])
    latest.timer = window.setTimeout(() => {
      suggest(v.trim()).then(h => { if (mine === latest.n) setHits(h) }).catch(() => { /* suggestions are a bonus */ })
    }, 140)
  }
  const add = async (v: string) => {
    if (!v.trim()) return
    close()
    if (!await onAdd(v, was.current || undefined)) return
    if (!keep) return setText('')
    was.current = v; setText(v)
    requestAnimationFrame(() => { if (document.activeElement === field.current) field.current?.select() })
  }
  return (
    <div className="suggest" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) close() }}>
      <div className="row">
        <input ref={field} value={text} placeholder={placeholder} aria-label={label} autoComplete="off" spellCheck={false}
          role={suggest && 'combobox'} aria-expanded={suggest ? hits.length > 0 : undefined}
          onChange={e => type(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void add(hits[active]?.value ?? text) }
            else if (e.key === 'ArrowDown' && hits.length) { e.preventDefault(); setActive((active + 1) % hits.length) }
            else if (e.key === 'ArrowUp' && hits.length) { e.preventDefault(); setActive((active - 1 + hits.length) % hits.length) }
            else if (e.key === 'Escape' && hits.length) { e.stopPropagation(); close() }
          }} />
        <button type="button" className="btn" disabled={busy || !text.trim()} onClick={() => void add(text)}>Add</button>
        {keep && text && <button type="button" className="clear" aria-label="Empty the search" onClick={() => { close(); type(''); field.current?.focus() }}><X size={14} /></button>}
      </div>
      {hits.length > 0 && (
        <ul className="hits" role="listbox">
          {hits.map((h, i) => (
            <li key={h.value} role="option" aria-selected={i === active}>
              <button type="button" tabIndex={-1} onMouseDown={e => e.preventDefault()} onClick={() => void add(h.value)}><span>{h.value.replace(/_/g, ' ')}</span><small>{h.detail}</small></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
