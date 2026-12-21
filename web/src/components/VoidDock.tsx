import { useEffect } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { blockOrder, meta } from '../blocks/meta.ts'
import { registry } from '../blocks/registry.ts'
import { addBlock } from '../state/board.ts'
import { useUI } from '../state/ui.ts'
import { Void } from './Void.tsx'

/** Blocks come out of the void, and go back into it. */
export function VoidDock() {
  const open = useUI(s => s.voidOpen), drag = useUI(s => s.drag)
  const set = (voidOpen: boolean) => useUI.setState({ voidOpen })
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
          <motion.div className="palette" role="menu" aria-label="Add a block" initial="hide" animate="show" exit="hide"
            variants={{ show: { opacity: 1, scale: 1, y: 0, transition: { type: 'spring', stiffness: 380, damping: 28, staggerChildren: 0.022 } }, hide: { opacity: 0, scale: 0.3, y: 120, transition: { duration: 0.2 } } }}>
            {blockOrder.map(type => {
              const { icon: Icon } = registry[type]
              return (
                <motion.button key={type} role="menuitem" variants={{ show: { opacity: 1, y: 0, scale: 1 }, hide: { opacity: 0, y: 50, scale: 0.5 } }}
                  onClick={() => { set(false); addBlock(type) }}>
                  <Icon size={21} /><b>{meta[type].name}</b><small>{meta[type].blurb}</small>
                </motion.button>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
      <button id="void" className="void-btn" aria-expanded={open} aria-label={open ? 'Close the block menu' : 'Add a block'} onClick={() => set(!open)}><Void /></button>
      <span className="dock-label" aria-hidden>{drag ? (drag.over ? 'Let go to remove' : 'Drop here to remove') : open ? 'Close' : 'Add a block'}</span>
    </div>
  )
}
