import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { blockOrder, meta } from '../blocks/meta.ts'
import { registry } from '../blocks/registry.ts'
import type { BlockType } from '../../../shared/types.ts'
import { ghost } from '../lib/ghost.ts'
import { addBlock, isStacked, spotAt, toWorld } from '../state/board.ts'
import { useUI } from '../state/ui.ts'
import { Void } from './Void.tsx'

/** Blocks come out of the void, and go back into it. */
export function VoidDock() {
  const open = useUI(s => s.voidOpen), drag = useUI(s => s.drag)
  const set = (voidOpen: boolean) => useUI.setState({ voidOpen, spot: null })
  const [carrying, setCarrying] = useState<BlockType | null>(null)
  const carried = useRef(false)

  /** Pull a tile out of the menu to choose where the block goes. A plain click still works. */
  function carry(e: PointerEvent, type: BlockType) {
    carried.current = false
    if (e.button || e.pointerType === 'touch' || isStacked()) return
    const move = (ev: globalThis.PointerEvent) => {
      if (!carried.current && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 8) return
      if (!carried.current) { carried.current = true; setCarrying(type); document.body.classList.add('moving') }
      ghost(spotAt(type, toWorld(ev.clientX, ev.clientY)))
    }
    const end = (ev: globalThis.PointerEvent) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end)
      if (!carried.current) return
      setCarrying(null); document.body.classList.remove('moving'); ghost(null)
      if (ev.type === 'pointercancel') return
      set(false)
      addBlock(type, {}, toWorld(ev.clientX, ev.clientY))
    }
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end)
  }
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
          <motion.div className={`palette ${carrying ? 'carrying' : ''}`} role="menu" aria-label="Add a block" initial="hide" animate="show" exit="hide"
            variants={{ show: { opacity: 1, scale: 1, y: 0, transition: { type: 'spring', stiffness: 380, damping: 28, staggerChildren: 0.022 } }, hide: { opacity: 0, scale: 0.3, y: 120, transition: { duration: 0.2 } } }}>
            {blockOrder.filter(t => !isStacked() || (t !== 'group' && t !== 'chat')).map(type => {
              const { icon: Icon } = registry[type]
              return (
                <motion.button key={type} role="menuitem" variants={{ show: { opacity: 1, y: 0, scale: 1 }, hide: { opacity: 0, y: 50, scale: 0.5 } }}
                  onPointerDown={e => carry(e, type)}
                  onClick={() => { if (carried.current) return; const { spot } = useUI.getState(); set(false); addBlock(type, {}, spot) }}>
                  <Icon size={21} /><b>{meta[type].name}</b><small>{meta[type].blurb}</small>
                </motion.button>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
      <button id="void" className="void-btn" aria-expanded={open} aria-label={open ? 'Close the block menu' : 'Add a block'} onClick={() => { useUI.setState({ places: false, chat: null }); set(!open) }}><Void /></button>
      <span className="dock-label" aria-hidden>{drag ? (drag.over ? 'Let go to remove' : 'Drop here to remove') : carrying ? 'Let go to place' : open ? 'Close' : 'Add a block'}</span>
    </div>
  )
}
