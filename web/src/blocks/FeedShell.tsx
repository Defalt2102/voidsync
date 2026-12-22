import type { ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowUp } from 'lucide-react'
import { NEEDS_COMPANION } from '../lib/feeds.ts'
import { isPhone } from '../lib/pack.ts'
import { useUI } from '../state/ui.ts'
import type { Feed } from '../lib/useFeed.ts'
import './feed.css'

export const NeedsCompanion = ({ children }: { children: ReactNode }) => (
  <div className="state"><p>{children}</p>{isPhone() ? <p className="dim">It’s a small extension for browsers on a computer. Phones can’t run it.</p>
    : <><p className="dim">It’s a small extension for this browser.</p><button className="btn primary" onClick={() => useUI.setState({ guide: true })}>Set it up</button></>}</div>
)

/** Shared frame for every feed: loading, empty, error, "new" pill and the scroll container. */
export function FeedShell({ feed, empty, children, tall }: { feed: Feed<any>; empty: ReactNode; children: ReactNode; tall?: boolean }) {
  const { items, loading, error, waiting, scroller, reload, showWaiting, page } = feed
  return (
    <>
      <div className="scroll feed" ref={scroller} tabIndex={-1}>
        {loading ? <div className={`skeleton ${tall ? 'tall' : ''}`} aria-label="Loading">{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</div>
          : error === NEEDS_COMPANION ? <NeedsCompanion>This block loads straight from your browser, which takes the VoidSync companion.</NeedsCompanion>
          : error ? <div className="state"><p>{error}</p><p className="dim">New items appear here by themselves once it’s back.</p><button className="btn" onClick={() => void reload()}>Try now</button></div>
          : !items.length ? <div className="state">{empty}</div>
          : <>{page?.notice && <p className="notice">{page.notice}</p>}{children}</>}
      </div>
      <AnimatePresence>
        {waiting.length > 0 && (
          <motion.button className="pill" onClick={showWaiting} initial={{ y: -50, x: '-50%' }} animate={{ y: 0, x: '-50%' }} exit={{ y: -50, x: '-50%' }}><ArrowUp size={14} />{waiting.length} new</motion.button>
        )}
      </AnimatePresence>
    </>
  )
}
