/** Your boards, bottom left. Blocks can be dropped on one to move there. */
import { useEffect, useRef, useState } from 'react'
import { DoorOpen, LayoutTemplate, Pencil, Plus, Trash2 } from 'lucide-react'
import { offer } from '../lib/menu.ts'
import { addBoard, removeBoard, renameBoard, switchBoard, useBoard } from '../state/board.ts'
import { useUI } from '../state/ui.ts'
import { SharedTab } from './Shared.tsx'
import { IconButton } from './ui.tsx'
import './boards.css'

export function Boards() {
  const boards = useBoard(s => s.boards), now = useBoard(s => s.board), loaded = useBoard(s => s.loaded)
  const [naming, setNaming] = useState<string | null>(null), bar = useRef<HTMLElement>(null), done = useRef(false)
  useEffect(() => { bar.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [now, boards.length])
  if (!loaded) return null
  const end = (id: string, name: string) => { if (done.current) return; done.current = true; setNaming(null); if (name.trim()) renameBoard(id, name.trim()) }
  const name = (id: string) => { done.current = false; setNaming(id) }
  return (
    <div className="bottom-left">
    <nav className="bar boards" aria-label="Boards" ref={bar}>
      {boards.map((b, i) => naming === b.id
        ? <input key={b.id} autoFocus defaultValue={b.name} maxLength={30} aria-label="Name of the board" onFocus={e => e.target.select()} onBlur={e => end(b.id, e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') end(b.id, e.currentTarget.value); else if (e.key === 'Escape') { e.stopPropagation(); end(b.id, '') } }} />
        : <button key={b.id} type="button" className="btn ghost" data-board={b.id} aria-current={b.id === now} title={`${b.name}. Double-click to rename`} onClick={() => switchBoard(b.id)} onDoubleClick={() => name(b.id)}
            onContextMenu={e => offer(e, [{ label: 'Rename board', icon: Pencil, run: () => name(b.id) }, { label: 'Let a guest look', icon: DoorOpen, run: () => useUI.setState({ guests: b.id }) }, i > 0 && { label: 'Delete board', icon: Trash2, more: [{ label: 'Delete it with its blocks', icon: Trash2, danger: true, run: () => removeBoard(b.id) }] }])}>{b.name}</button>)}
      <IconButton label="New board" onClick={() => { const id = addBoard(); if (id) name(id) }}><Plus size={16} /></IconButton>
      <IconButton label="Templates" onClick={() => useUI.setState({ templates: true })}><LayoutTemplate size={16} /></IconButton>
      <IconButton label="Let a guest look" onClick={() => useUI.setState({ guests: now })}><DoorOpen size={16} /></IconButton>
    </nav>
    <SharedTab />
    </div>
  )
}
