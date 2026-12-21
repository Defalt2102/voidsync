import { useEffect, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMenu, type Item } from '../lib/menu.ts'
import { layer, usePopover } from '../lib/popover.ts'
import './context-menu.css'

const close = () => useMenu.setState({ open: null })
export function ContextMenu() {
  const open = useMenu(s => s.open)
  return open && createPortal(<Menu key={`${open.x},${open.y}`} {...open} />, layer())
}

function Menu({ x, y, sections }: { x: number; y: number; sections: Item[][] }) {
  const [inner, enter] = useState<Item | null>(null)
  const el = usePopover({ x, y }, close, inner)
  useEffect(() => { if (inner) el.current!.querySelector<HTMLElement>('button')?.focus() }, [inner, el])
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
