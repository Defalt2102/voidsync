import { AnimatePresence, motion } from 'motion/react'
import { dismiss, useUI } from '../state/ui.ts'
import { spring } from './ui.tsx'

export function Toasts() {
  const toasts = useUI(s => s.toasts)
  return (
    <div className="toasts" role="status">
      <AnimatePresence>
        {toasts.map(t => (
          <motion.div key={t.id} layout className="toast" initial={{ opacity: 0, y: -30, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={spring}>
            {t.text}{t.action && <button onClick={() => { t.action!.run(); dismiss(t.id) }}>{t.action.label}</button>}{t.ms && <i className="left" style={{ animationDuration: `${t.ms}ms` }} />}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
