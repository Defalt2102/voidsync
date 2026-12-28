/** The open block. Those opened just before stay loaded, so going back is instant, and what still plays moves into the corner instead of stopping. */
import { knob } from '../../lib/knobs.ts'
import { Suspense, useCallback, useEffect, useRef, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from 'react'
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
import { place } from '../../lib/ghost.ts'
import { grabFloat, pinOf, rectOf } from '../../lib/pins.ts'
import { canPopOut, popOut, useWidgets } from '../../lib/widget.ts'
import { open, useApp } from '../../state/app.ts'
import { allBoards, boardOf, duplicateBlock, GRID, moveToBoard, removeBlock, updateAnywhere, useBoard, type Rect } from '../../state/board.ts'
import { useRooms } from '../../state/rooms.ts'
import { useSession } from '../../state/session.ts'
import { BlockSettings } from '../BlockSettings.tsx'
import { hueOf } from '../BlockFrame.tsx'
import { useMark } from '../../lib/mark.ts'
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
  useEffect(() => () => useKept.setState({ behind: [], corner: [] }), []); useMark('corner', corner.length > 0)
  // Always in the same order: a player that's moved in the page starts over.
  return [...new Set([...(at ? [at] : []), ...behind, ...corner])].sort().map(id => <Pane key={id} id={id} mode={id === at ? 'open' : corner.includes(id) ? 'corner' : 'behind'} n={corner.indexOf(id)} />)
}
/** The small player is dragged by its head and sized at its edges, like a pinned chat. Until then it's where the CSS puts it. */
const LEAST = { w: 240, h: 172 }, EDGES = [['e', 1, 0], ['s', 0, 1], ['w', -1, 0], ['n', 0, -1], ['se', 1, 1], ['nw', -1, -1], ['ne', 1, -1], ['sw', -1, 1]] as const
const onSize = (f: () => void) => { addEventListener('resize', f); return () => removeEventListener('resize', f) }
function useFloat(id: string, on: boolean) {
  const el = useRef<HTMLElement>(null), stop = useRef<(() => void) | null>(null), pin = useApp(s => (on ? s.floats[id] : undefined))
  useSyncExternalStore(onSize, () => (pin ? `${innerWidth},${innerHeight}` : ''))
  const save = (r: Rect) => useApp.setState(s => ({ floats: { ...s.floats, [id]: pinOf(r) } })), at = pin && rectOf(pin, LEAST)
  const now = () => { const b = el.current!.getBoundingClientRect(); return at ?? { x: b.x, y: b.y, w: b.width, h: b.height } }
  useEffect(() => () => { stop.current?.(); stop.current = null }, [on])
  // The block that opens is the same element, and React only takes back what it set itself.
  useEffect(() => { if (!on) el.current?.classList.remove('floats', 'settled') }, [on])
  return {
    el, floats: !!at, style: at && { transform: place(at.x, at.y), width: at.w, height: at.h },
    grab(e: PointerEvent, x = 0, y = 0) {
      if (!on || e.button || (e.target as Element).closest('button')) return
      e.preventDefault()
      const node = el.current!, start = now()
      stop.current = grabFloat(e, node, start, x || y ? { x, y } : null, { least: LEAST, save, onStart: () => { node.classList.add('floats', 'settled'); Object.assign(node.style, { transform: place(start.x, start.y), width: `${start.w}px`, height: `${start.h}px` }) } })
    },
    keys(e: KeyboardEvent) {
      const d = ({ ArrowLeft: [-GRID, 0], ArrowRight: [GRID, 0], ArrowUp: [0, -GRID], ArrowDown: [0, GRID] } as Record<string, number[]>)[e.key]
      if (!on || !d || e.target !== e.currentTarget) return
      const r = now(); e.preventDefault(); save(rectOf(pinOf(e.shiftKey ? { ...r, w: r.w + d[0], h: r.h + d[1] } : { ...r, x: r.x + d[0], y: r.y + d[1] }), LEAST))
    },
  }
}
function Pane({ id, mode, n }: { id: string; mode: 'open' | 'corner' | 'behind'; n: number }) {
  const block = useBoard(s => s.blocks[id] ?? s.elsewhere[id]), usual = useSession(s => s.look.skin), settings = useBoard(s => s.settings === id), out = useWidgets(s => s.out.includes(id))
  const setConfig = useCallback((c: Record<string, unknown>) => updateAnywhere(id, c), [id])
  const board = useBoard(s => (block ? [...s.boards, ...s.desks].find(b => b.id === (block.board ?? 'main'))?.name : ''))
  const small = mode === 'corner', float = useFloat(id, small)
  if (!block || block.type === 'group' || !registry[block.type]) return null
  const { icon: Icon, View, Head } = registry[block.type as ViewType], skin = isSkin(block.config.skin) ? block.config.skin : usual, title = block.title || meta[block.type].name
  const leave = () => useKept.setState(k => ({ corner: k.corner.filter(x => x !== id) }))
  return (
    <article ref={float.el} className={`block pane is-${mode} block-${block.type} ${float.floats ? 'floats' : ''}`} onAnimationEnd={e => { if (small && e.target === e.currentTarget) e.currentTarget.classList.add('settled') }} data-block={id} data-skin={skin === 'plain' ? undefined : skin} aria-label={title} aria-hidden={mode === 'behind' || undefined} style={{ '--n': n, ...float.style, ...(block.accent && { '--hue': hueOf(block.accent) }) } as object}
      onContextMenu={e => offer(e, blockItems(block))}>
      <div className="shell">
        <header className="block-head" onPointerDown={float.grab} onKeyDown={float.keys} {...(small && { tabIndex: 0, 'aria-label': `${title}. Arrow keys move it, with Shift they change its size` })}><Icon size={18} /><h2>{title}</h2>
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
      {small && EDGES.map(([k, x, y]) => <i key={k} className={`grip ${k}`} onPointerDown={e => float.grab(e, x, y)} />)}
    </article>
  )
}
