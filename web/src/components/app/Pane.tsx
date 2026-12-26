/** The open block. Those opened just before stay loaded, so going back is instant, and what still plays moves into the corner instead of stopping. */
import { knob } from '../../lib/knobs.ts'
import { Suspense, useCallback, useEffect } from 'react'
import { AnimatePresence } from 'motion/react'
import { AppWindow, CopyPlus, Ellipsis, Group as GroupIcon, LayoutDashboard, Maximize2, Settings2, Trash2, Ungroup, X } from 'lucide-react'
import { create } from 'zustand'
import { isSkin } from '../../../../shared/look.ts'
import type { Block } from '../../../../shared/types.ts'
import { meta } from '../../blocks/meta.ts'
import { registry, type ViewType } from '../../blocks/registry.ts'
import { offer, openMenu, type Item } from '../../lib/menu.ts'
import { parentOf, put } from '../../lib/rows.ts'
import { carrying } from '../../lib/spring.ts'
import { canPopOut, popOut, useWidgets } from '../../lib/widget.ts'
import { open, useApp } from '../../state/app.ts'
import { allBoards, boardOf, duplicateBlock, moveToBoard, removeBlock, updateAnywhere, useBoard } from '../../state/board.ts'
import { useRooms } from '../../state/rooms.ts'
import { useSession } from '../../state/session.ts'
import { BlockSettings } from '../BlockSettings.tsx'
import { hueOf } from '../BlockFrame.tsx'
import { Boundary } from '../Boundary.tsx'
import { IconButton } from '../ui.tsx'
import { arrange, rowsOf } from './places.ts'

/** Hidden ones, newest first, and those that play in the corner. */
const useKept = create<{ behind: string[]; corner: string[] }>(() => ({ behind: [], corner: [] }))
const inBoard = (id: string) => { const s = useBoard.getState(); return s.blocks[id] ?? s.elsewhere[id] }
/** Whether leaving it would stop something. */
function plays(b: Block) {
  const room = useRooms.getState().rooms[b.config.room]
  if (!b.config.solo && room && !room.state.playing) return false
  const el = document.querySelector(`.pane[data-block="${CSS.escape(b.id)}"]`), film = el?.querySelector('video')
  return film ? !film.paused : !!el?.querySelector('iframe')
}
// Before anything is drawn anew, as the players would be gone by then.
useApp.subscribe((s, p) => {
  const was = p.at.kind === 'block' ? p.at.id : '', now = s.at.kind === 'block' ? s.at.id : ''
  if (was === now) return
  const b = was ? inBoard(was) : undefined
  useKept.setState(k => {
    const behind = k.behind.filter(id => id !== now && id !== was), corner = k.corner.filter(id => id !== now && id !== was)
    if (b?.type === 'room') { if (plays(b)) corner.push(was) }
    // Being in them counts as being there, so they close.
    else if (b && b.type !== 'stream' && b.type !== 'radio') behind.unshift(was)
    return { behind: behind.slice(0, carrying() ? 30 : knob('kept-panes')), corner }
  })
})

export function blockItems(b: Block): (Item | false)[] {
  const id = b.id, places = allBoards().filter(x => x.id !== boardOf(b))
  // The same as holding them together in the sidebar, for whoever can't drag.
  const { blocks } = useBoard.getState(), here = blocks[id], rows = rowsOf(blocks), home = parentOf(rows, id), free = here && !here.config.lock && !blocks[home ?? '']?.config.lock, name = (x: string) => blocks[x].title || meta[blocks[x].type].name
  const mates = rows.filter(r => r.id !== id && r.id !== home && !blocks[r.id].config.lock)
  return [{ label: 'Block settings', icon: Settings2, run: () => { open({ kind: 'block', id }); useBoard.setState({ settings: id }) } }, canPopOut() && { label: 'Open in its own window', icon: AppWindow, run: () => popOut(b) },
    { label: 'Duplicate block', icon: CopyPlus, run: () => duplicateBlock(id) }, places.length > 0 && !b.config.lock && { label: 'Move to another board', icon: LayoutDashboard, more: places.map(x => ({ label: x.name, run: () => moveToBoard(id, x.id) })) },
    free && !home && mates.length > 0 && { label: 'Group with', icon: GroupIcon, more: mates.slice(0, 14).map(r => ({ label: name(r.id), run: () => arrange(put(rows, id, r.in ? { into: r.id, at: r.in.length } : { hold: r.id }), id) })) },
    free && !!home && { label: 'Take out of the group', icon: Ungroup, run: () => arrange(put(rows, id, { after: home! }), id) },
    !b.config.lock && { label: 'Remove block', icon: Trash2, danger: true, run: () => removeBlock(id) }]
}

export function Panes() {
  const at = useApp(s => (s.at.kind === 'block' ? s.at.id : '')), { behind, corner } = useKept()
  useEffect(() => () => useKept.setState({ behind: [], corner: [] }), [])
  // Always in the same order: a player that's moved in the page starts over.
  return [...new Set([...(at ? [at] : []), ...behind, ...corner])].sort().map(id => <Pane key={id} id={id} mode={id === at ? 'open' : corner.includes(id) ? 'corner' : 'behind'} n={corner.indexOf(id)} />)
}
function Pane({ id, mode, n }: { id: string; mode: 'open' | 'corner' | 'behind'; n: number }) {
  const block = useBoard(s => s.blocks[id] ?? s.elsewhere[id]), usual = useSession(s => s.look.skin), settings = useBoard(s => s.settings === id), out = useWidgets(s => s.out.includes(id))
  const setConfig = useCallback((c: Record<string, unknown>) => updateAnywhere(id, c), [id])
  const board = useBoard(s => (block ? [...s.boards, ...s.desks].find(b => b.id === (block.board ?? 'main'))?.name : ''))
  if (!block || block.type === 'group' || !registry[block.type]) return null
  const { icon: Icon, View, Head } = registry[block.type as ViewType], skin = isSkin(block.config.skin) ? block.config.skin : usual, title = block.title || meta[block.type].name
  const leave = () => useKept.setState(k => ({ corner: k.corner.filter(x => x !== id) }))
  return (
    <article className={`block pane is-${mode} block-${block.type}`} data-block={id} data-skin={skin === 'plain' ? undefined : skin} aria-label={title} aria-hidden={mode === 'behind' || undefined} style={{ '--n': n, ...(block.accent && { '--hue': hueOf(block.accent) }) } as object}
      onContextMenu={e => offer(e, blockItems(block))}>
      <div className="shell">
        <header className="block-head"><Icon size={18} /><h2>{title}</h2>
          {mode === 'corner' ? <><IconButton label="Open it again" onClick={() => open({ kind: 'block', id })}><Maximize2 size={15} /></IconButton><IconButton label="Close" onClick={leave}><X size={16} /></IconButton></> : <>
            {Head && <Suspense fallback={null}><Head block={block} config={block.config} setConfig={setConfig} /></Suspense>}
            <IconButton label="More about this block" onClick={e => openMenu(e.currentTarget, blockItems(block))}><Ellipsis size={18} /></IconButton></>}
        </header>
        <div className="block-body"><Boundary>
          {out ? <div className="is-out"><p>This block is in its own window.</p></div> : <Suspense fallback={null}><View block={block} config={block.config} setConfig={setConfig} /></Suspense>}
          <AnimatePresence>{settings && mode === 'open' && <BlockSettings key="s" block={block} setConfig={setConfig} onRemove={() => removeBlock(id)} />}</AnimatePresence>
        </Boundary></div>
        <footer className="pane-foot"><button type="button" className="btn ghost" aria-expanded={settings} onClick={() => useBoard.setState({ settings: settings ? null : id })}><Settings2 size={15} />Block settings</button>{canPopOut() && !out && <button type="button" className="btn ghost" onClick={() => popOut(block)}><AppWindow size={15} />Own window</button>}<span>{board}</span></footer>
      </div>
    </article>
  )
}
