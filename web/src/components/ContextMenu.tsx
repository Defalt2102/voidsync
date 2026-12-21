import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMenu, type Item } from '../lib/menu.ts'
import './context-menu.css'

const close = () => useMenu.setState({ open: null })
export function ContextMenu() {
  const open = useMenu(s => s.open)
  // An open dialog makes everything outside it unusable, so the menu goes inside.
  return open && createPortal(<Menu key={`${open.x},${open.y}`} {...open} />, [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body)
}

function Menu({ x, y, sections }: { x: number; y: number; sections: Item[][] }) {
  const el = useRef<HTMLDivElement>(null)
  const [inner, enter] = useState<Item | null>(null)
  useLayoutEffect(() => {
    const m = el.current!, before = document.activeElement as HTMLElement | null
    m.showPopover()
    m.focus({ preventScroll: true })
    return () => before?.focus?.({ preventScroll: true })
  }, [])
  useLayoutEffect(() => {
    const m = el.current!, w = m.offsetWidth, h = m.offsetHeight
    const left = x + w > innerWidth - 8 ? Math.max(8, x - w) : x, top = Math.max(8, Math.min(y, innerHeight - h - 8))
    Object.assign(m.style, { left: `${left}px`, top: `${top}px`, transformOrigin: `${x - left}px ${y - top}px` })
    if (inner) m.querySelector<HTMLElement>('button')?.focus()
  }, [x, y, inner])
  useEffect(() => {
    const away = (e: Event) => { if (!el.current?.contains(e.target as Node)) close() }
    addEventListener('pointerdown', away, true); addEventListener('wheel', away, { capture: true, passive: true })
    addEventListener('blur', close); addEventListener('resize', close)
    return () => { removeEventListener('pointerdown', away, true); removeEventListener('wheel', away, true); removeEventListener('blur', close); removeEventListener('resize', close) }
  }, [])
  function keys(e: KeyboardEvent) {
    const all = [...el.current!.querySelectorAll<HTMLElement>('button')], i = all.indexOf(document.activeElement as HTMLElement)
    const go = { ArrowDown: i + 1, ArrowUp: i < 0 ? all.length - 1 : i - 1 + all.length, Home: 0, End: all.length - 1 }[e.key]
    e.stopPropagation()
    if (go !== undefined) all[go % all.length]?.focus()
    else if (e.key === 'ArrowRight' && all[i]?.ariaHasPopup) all[i].click()
    else if (e.key === 'ArrowLeft' && inner) enter(null)
    else if (e.key === 'Escape' || e.key === 'Tab') close()
    else return
    e.preventDefault()
  }
  const row = (i: Item, n: number) => {
    const Icon = i.icon
    return (
      <button key={n} type="button" role="menuitem" className={i.danger ? 'danger' : ''} aria-haspopup={i.more ? 'menu' : undefined}
        onClick={() => { if (i.more) return enter(i); close(); i.run?.() }}>
        {Icon ? <Icon size={16} /> : <i />}<span>{i.label}</span>{i.more && <ChevronRight size={15} />}
      </button>
    )
  }
  return (
    <div ref={el} className="menu" role="menu" popover="manual" tabIndex={-1} onKeyDown={keys} onClick={e => e.stopPropagation()}>
      {inner ? <div className="inner" key="inner"><button type="button" className="back" onClick={() => enter(null)}><ChevronLeft size={16} /><span>{inner.label}</span></button>{inner.more!.map(row)}</div>
        : sections.map((s, n) => <div key={n} role="group">{s.map(row)}</div>)}
    </div>
  )
}
