/** Shows that more popups wait behind the one that's open: edges of cards below it, and how many there are. Whose turn it is: state/queue.ts. */
import { useEffect, useRef } from 'react'
import { LINE, useLine } from '../state/queue.ts'
import './in-line.css'

export function InLine() {
  const { now, waiting } = useLine(), n = waiting.length, tag = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!now || !n) return
    const t = tag.current!, find = () => document.querySelector<HTMLElement>(LINE[now].map(c => `dialog${c}:is([open], :popover-open)`).join())
    let front: HTMLElement | null = null
    const grown = new ResizeObserver(() => place())
    function place() {
      if (!front) return
      const r = front.getBoundingClientRect()
      t.style.left = `${r.left + r.width / 2}px`; t.style.top = `${Math.min(r.bottom + Math.min(n, 3) * 9 + 10, innerHeight - 34)}px`
    }
    // Windows load and take turns within one popup, such as the first steps.
    function look() {
      const d = find()
      if (d === front) return
      if (front) { delete front.dataset.behind; grown.disconnect() }
      front = d
      if (t.matches(':popover-open')) t.hidePopover()
      if (!d) return
      d.dataset.behind = String(Math.min(n, 3)); grown.observe(d); t.showPopover(); place(); setTimeout(place, 600)
    }
    look()
    const seen = new MutationObserver(look)
    seen.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'popover'] })
    addEventListener('resize', place)
    return () => { seen.disconnect(); grown.disconnect(); removeEventListener('resize', place); if (front) delete front.dataset.behind; if (t.matches(':popover-open')) t.hidePopover() }
  }, [now, n])
  return now && n ? <span ref={tag} popover="manual" className="in-line" role="status">{n === 1 ? 'One more after this' : `${n} more after this`}</span> : null
}
