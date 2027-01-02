import { Fragment, useEffect, useRef, useState, type KeyboardEvent as Key, type PointerEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Boxes, CornerDownRight, Trash2 } from 'lucide-react'
import { meta, shelves } from '../blocks/meta.ts'
import { Seek } from '../blocks/chat/Seek.tsx'
import { registry } from '../blocks/registry.ts'
import { fits } from '../lib/crowd.ts'
import type { BlockType } from '../../../shared/types.ts'
import { useSeen } from '../lib/flair.ts'
import { holeNear } from '../lib/rest.ts'
import { ghost } from '../lib/ghost.ts'
import { offer } from '../lib/menu.ts'
import { addBlock, awayGroups, dropAway, isStacked, offered, spotAt, takeBack, toWorld, useBoard } from '../state/board.ts'
import { useSession, worn } from '../state/session.ts'
import { useUI } from '../state/ui.ts'
import { Void } from './Void.tsx'
import './void-menu.css'

/** The shelf shown last where only one fits. */
let last = 0

/** Everything at a glance, on shelves. What a block is for stands below, for the one being pointed at. Small screens show one shelf at a time. */
function Menu({ carrying, carry, pick }: { carrying: boolean; carry: (e: PointerEvent, type: BlockType, other?: boolean) => void; pick: (type: BlockType, other?: boolean) => void }) {
  const root = useRef<HTMLDivElement>(null), [q, setQ] = useState(''), [shelf, setShelf] = useState(last), [at, setAt] = useState<BlockType | null>(null), [other, setOther] = useState(false)
  const may = offered().filter(t => !isStacked() || (t !== 'group' && t !== 'chat')), seeking = !!q.trim()
  const hit = (t: BlockType) => fits(q, meta[t].name, meta[t].blurb, meta[t].also ?? ''), named = (t: BlockType) => fits(q, meta[t].name)
  const hits = seeking ? may.filter(hit).sort((a, b) => Number(named(b)) - Number(named(a))) : [], first = hits[0], told = at ?? first
  const elsewhere = useBoard(s => s.elsewhere), away = isStacked() ? [] : awayGroups(elsewhere)
  const point = (t: BlockType, or = false) => { setAt(t); setOther(or) }, or = at && other ? meta[at].or : undefined
  // Typing finds a block right away. On a touchscreen that would only bring up the keyboard.
  useEffect(() => { if (!matchMedia('(pointer: coarse)').matches) root.current?.querySelector('input')?.focus({ preventScroll: true }) }, [])
  function keys(e: Key) {
    const inField = e.target instanceof HTMLInputElement
    if (e.key === 'Enter' && inField && first) return pick(first)
    const down = e.key === 'ArrowDown', side = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!down && e.key !== 'ArrowUp' && !(side && !inField)) return
    const rows = [...root.current!.querySelectorAll('section')].map(s => [...s.querySelectorAll<HTMLElement>('button:not(.out)')].filter(b => b.offsetParent)).filter(r => r.length)
    const x = rows.findIndex(r => r.includes(e.target as HTMLElement)), y = rows[x]?.indexOf(e.target as HTMLElement) ?? -1, all = rows.flat()
    e.preventDefault()
    if (side) { const next = rows[x + side]; return next?.[Math.min(y, next.length - 1)].focus() }
    const to = x < 0 ? (down ? 0 : -1) : all.indexOf(e.target as HTMLElement) + (down ? 1 : -1)
    if (to < 0) root.current!.querySelector('input')!.focus(); else all[to]?.focus()
  }
  return (
    <motion.div ref={root} className={`void-menu ${carrying ? 'carrying' : ''} ${seeking ? 'seeking' : ''}`} role="dialog" aria-label="Add a block" onKeyDown={keys} initial="hide" animate="show" exit="hide"
      variants={{ show: { opacity: 1, scale: 1, y: 0, transition: { type: 'spring', stiffness: 380, damping: 28, staggerChildren: 0.03 } }, hide: { opacity: 0, scale: 0.3, y: 120, transition: { duration: 0.2 } } }}>
      <Seek value={q} onChange={setQ} label="Find a block" />
      <div className="tabs">{shelves.map((s, i) => <button key={s.name} type="button" aria-pressed={shelf === i} onClick={() => { last = i; setShelf(i); setQ('') }}>{s.name}</button>)}</div>
      <div className="shelves" onPointerLeave={() => setAt(null)}>
        {shelves.map((s, i) => (
          <motion.section key={s.name} className={shelf === i ? 'on' : ''} aria-label={s.name} variants={{ show: { opacity: 1, y: 0 }, hide: { opacity: 0, y: 40, transition: { duration: 0.2 } } }}>
            <h3>{s.name}</h3>
            {s.types.filter(t => may.includes(t)).map(type => {
              const { icon: Icon } = registry[type], { or } = meta[type], out = seeking && !hit(type)
              return <Fragment key={type}>
                <button type="button" className={out ? 'out' : type === first ? 'first' : ''} aria-describedby={`about-${type}`}
                  onPointerDown={e => carry(e, type)} onPointerEnter={() => point(type)} onFocus={() => point(type)} onBlur={() => setAt(null)} onClick={() => pick(type)}>
                  <Icon size={18} /><b>{meta[type].name}</b><small id={`about-${type}`}>{meta[type].blurb}</small>
                </button>
                {or && <button type="button" className={`or ${out ? 'out' : ''}`} aria-label={`${meta[type].name}: ${or.name}`} aria-describedby={`or-${type}`}
                  onPointerDown={e => carry(e, type, true)} onPointerEnter={() => point(type, true)} onFocus={() => point(type, true)} onBlur={() => setAt(null)} onClick={() => pick(type, true)}>
                  <CornerDownRight size={15} /><b>{or.name}</b><small id={`or-${type}`}>{or.blurb}</small></button>}
              </Fragment>
            })}
          </motion.section>
        ))}
      </div>
      {away.length > 0 && <div className="away" role="group" aria-label="Put away"><small>Put away</small>{away.map(({ mat, on }) => {
        const name = mat.title || meta.group.name
        return <button key={mat.id} type="button" className="btn" title={`Bring back ${name}: ${on.map(b => b.title || meta[b.type].name).join(', ')}`} onClick={() => { useUI.setState({ voidOpen: false, spot: null }); takeBack(mat.id) }}
          onContextMenu={e => offer(e, [{ label: 'Bring back', icon: Boxes, run: () => { useUI.setState({ voidOpen: false }); takeBack(mat.id) } }], [{ label: 'Remove with its blocks', icon: Trash2, danger: true, run: () => dropAway(mat.id) }])}><Boxes size={15} /><b>{name}</b><small>{on.length}</small></button>
      })}</div>}
      <p className="about" aria-live="polite">{seeking && !first ? 'No block fits that' : told ? <><b>{meta[told].name}{or && `: ${or.name.toLowerCase()}`}</b> {or?.blurb ?? meta[told].blurb}</> : isStacked() ? 'Click a block to add it' : 'Click a block to add it, or drag it to where you want it'}</p>
    </motion.div>
  )
}

/** Blocks come out of the void, and go back into it. */
export function VoidDock() {
  const hole = useRef<HTMLButtonElement>(null), { calm } = worn(useSession())
  useSeen(hole, calm)
  const open = useUI(s => s.voidOpen), drag = useUI(s => s.drag)
  const set = (voidOpen: boolean) => useUI.setState({ voidOpen, spot: null })
  const [carrying, setCarrying] = useState<BlockType | null>(null)
  const carried = useRef(false)

  /** Pull a tile out of the menu to choose where the block goes. A plain click still works. */
  function carry(e: PointerEvent, type: BlockType, other = false) {
    const or = other ? meta[type].or : undefined
    carried.current = false
    if (e.button || e.pointerType === 'touch' || isStacked()) return
    const move = (ev: globalThis.PointerEvent) => {
      if (!carried.current && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 8) return
      if (!carried.current) { carried.current = true; setCarrying(type); document.body.classList.add('moving') }
      ghost(spotAt(type, toWorld(ev.clientX, ev.clientY), or))
    }
    const end = (ev: globalThis.PointerEvent) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end)
      if (!carried.current) return
      setCarrying(null); document.body.classList.remove('moving'); ghost(null)
      if (ev.type === 'pointercancel') return
      set(false)
      addBlock(type, or?.config, toWorld(ev.clientX, ev.clientY), or)
    }
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end)
  }
  useEffect(() => { holeNear('drag', !!drag); return () => holeNear('drag', false) }, [drag])
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { set(false); document.getElementById('void')?.focus() } }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [open])
  return (
    <div className={`dock ${open ? 'open' : ''} ${drag ? 'hungry' : ''} ${drag?.over ? 'feeding' : ''}`}>
      <AnimatePresence>
        {open && (
          <Menu carrying={!!carrying} carry={carry} pick={(type, other) => { if (carried.current) return; const { spot } = useUI.getState(), or = other ? meta[type].or : undefined; set(false); addBlock(type, or?.config, spot, or) }} />
        )}
      </AnimatePresence>
      <button ref={hole} id="void" className="void-btn slow" onPointerEnter={() => holeNear('mouse', true)} onPointerLeave={() => holeNear('mouse', false)} aria-expanded={open} aria-label={open ? 'Close the block menu' : 'Add a block'} onClick={() => { useUI.setState({ places: false, chat: null }); set(!open) }}><Void /></button>
      <span className="dock-label" aria-hidden>{drag ? (drag.over ? 'Let go to remove' : 'Drop here to remove') : carrying ? 'Let go to place' : open ? 'Close' : 'Add a block'}</span>
    </div>
  )
}
