/** The blocks in the sidebar, and dragging them: the list makes room while you drag, and two that are held together become a group. Where things go: lib/rows.ts. */
import { knob } from '../../lib/knobs.ts'
import { useLayoutEffect, useRef, type PointerEvent as Press, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Pencil, Trash2, Ungroup } from 'lucide-react'
import { create } from 'zustand'
import type { Block } from '../../../../shared/types.ts'
import { meta } from '../../blocks/meta.ts'
import { registry } from '../../blocks/registry.ts'
import { calm } from '../../lib/calm.ts'
import { offer } from '../../lib/menu.ts'
import { aim, parentOf, put, same, type Row, type Spot, type Target } from '../../lib/rows.ts'
import { open, useApp } from '../../state/app.ts'
import { updateBlock, useBoard } from '../../state/board.ts'
import { nameOf, removeGroup } from '../../state/groups.ts'
import { useRooms } from '../../state/rooms.ts'
import { called } from '../../state/social.ts'
import { hueOf } from '../BlockFrame.tsx'
import { Avatar } from '../ui.tsx'
import { arrange, rowsOf } from './places.ts'
import { blockItems } from './Pane.tsx'
import { fold, Part } from './Part.tsx'

interface Drag { id: string; group: boolean; rows: Row[]; /** The block it's being held on, on the way to a group. */ hold: string | null }
const useDrag = create<{ now: Drag | null }>(() => ({ now: null }))
const spotsIn = (list: HTMLElement): Spot[] => {
  // Not where things are on screen, as they're still on their way there.
  const top = (el: HTMLElement | null): number => (!el || el === list ? 0 : el.offsetTop + top(el.offsetParent as HTMLElement | null))
  return [...list.querySelectorAll<HTMLElement>('[data-seat]')].map(el => ({ id: el.dataset.seat!, kind: (el.dataset.kind ?? 'block') as Spot['kind'], group: el.dataset.in, top: top(el), h: el.offsetHeight }))
}

/** Begins once the pointer has moved a little, so a click stays a click. */
function grab(e: Press, id: string, group: boolean) {
  if (e.button !== 0 || e.pointerType === 'touch' || useDrag.getState().now) return
  const from = { x: e.clientX, y: e.clientY }, row = (e.currentTarget as HTMLElement).closest<HTMLElement>(group ? '[data-folder]' : '[data-seat]')!, list = row.closest<HTMLElement>('.app-blocks')!, scroll = list.closest<HTMLElement>('.scroll')!
  const at = row.getBoundingClientRect(), ghost = document.createElement('div')
  let on = false, y = from.y, frame = 0, timer: ReturnType<typeof setTimeout> | undefined
  const { blocks } = useBoard.getState(), locked = !!blocks[id]?.config.lock, home = parentOf(rowsOf(blocks), id)
  const set = (p: Partial<Drag>) => useDrag.setState(s => (s.now ? { now: { ...s.now, ...p } } : s))
  const letGo = () => { clearTimeout(timer); timer = undefined; if (useDrag.getState().now?.hold) set({ hold: null }) }
  function begin() {
    on = true
    ghost.className = 'app-drag'; ghost.style.width = `${at.width}px`; ghost.append(row.cloneNode(true))
    document.querySelector('.app-mode')!.append(ghost); document.documentElement.classList.add('app-dragging')
    useDrag.setState({ now: { id, group, rows: rowsOf(blocks), hold: null } })
    frame = requestAnimationFrame(roll)
  }
  /** Scrolls a long list at its ends. */
  function roll() {
    const r = scroll.getBoundingClientRect(), by = y < r.top + 40 ? -1 : y > r.bottom - 40 ? 1 : 0
    if (by) { const was = scroll.scrollTop; scroll.scrollTop += by * 7; if (scroll.scrollTop !== was) look() }
    frame = requestAnimationFrame(roll)
  }
  function look() {
    const now = useDrag.getState().now!, t = aim(spotsIn(list), y - list.getBoundingClientRect().top, { id, group })
    if (t && 'hold' in t) {
      if (now.hold === t.hold) return
      letGo()
      const other = useBoard.getState().blocks[t.hold]
      if (locked || !other || other.config.lock) return
      set({ hold: t.hold })
      timer = setTimeout(() => { timer = undefined; set({ rows: put(useDrag.getState().now!.rows, id, t), hold: null }) }, knob('group-hold'))
      return
    }
    letGo()
    if (t) go(t)
  }
  function go(t: Target) {
    const was = useDrag.getState().now!.rows, rows = put(was, id, t), parent = parentOf(rows, id)
    if (same(was, rows)) return
    // Locked blocks and groups keep what's in them.
    const held = (g?: string) => !!g && !!useBoard.getState().blocks[g]?.config.lock
    if (!group && parent !== home && (locked || held(parent) || held(home))) return
    set({ rows })
  }
  function move(ev: PointerEvent) {
    y = ev.clientY
    if (!on) { if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 5) return; begin() }
    ev.preventDefault()
    ghost.style.transform = `translate(${at.x + ev.clientX - from.x}px, ${at.y + ev.clientY - from.y}px)`
    look()
  }
  function end(drop: boolean) {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', off); removeEventListener('keydown', key, true); removeEventListener('blur', off)
    if (!on) return
    cancelAnimationFrame(frame); clearTimeout(timer)
    const { rows } = useDrag.getState().now!, stop = (c: Event) => { c.preventDefault(); c.stopPropagation() }
    addEventListener('click', stop, true); setTimeout(() => removeEventListener('click', stop, true))
    document.documentElement.classList.remove('app-dragging')
    if (drop) arrange(rows, id)
    useDrag.setState({ now: null })
    // It settles into its place in the list.
    const seat = list.querySelector<HTMLElement>(`[data-${group ? 'folder' : 'seat'}="${CSS.escape(id)}"]`)?.getBoundingClientRect()
    if (!seat || calm()) return ghost.remove()
    ghost.classList.add('landing')
    ghost.animate({ transform: `translate(${seat.x}px, ${seat.y}px)` }, { duration: 200, easing: 'cubic-bezier(.2, .9, .3, 1)', fill: 'forwards' }).finished.finally(() => ghost.remove())
  }
  const up = () => end(true), off = () => end(false), key = (k: KeyboardEvent) => { if (k.key === 'Escape' && on) { k.preventDefault(); k.stopPropagation(); end(false) } }
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', off); addEventListener('keydown', key, true); addEventListener('blur', off)
}

/** Everything glides to its new place. Those in a group go along with it, so only what's left is theirs. */
function useGliding(rows: Row[]) {
  const list = useRef<HTMLUListElement>(null), was = useRef(new Map<string, number>()), all = () => [...list.current?.querySelectorAll<HTMLElement>('[data-folder], [data-seat]:not([data-kind])') ?? []], idOf = (el: HTMLElement) => el.dataset.folder ?? el.dataset.seat!
  useLayoutEffect(() => {
    if (!list.current) return
    const seen = new Map<string, number>(), by = new Map<HTMLElement, number>(), els = all(), still = calm()
    for (const el of els) for (const a of el.getAnimations()) if (a.id === 'glide') a.cancel()
    const top = list.current.getBoundingClientRect().top
    for (const el of els) {
      const id = idOf(el), now = el.getBoundingClientRect().top - top, before = was.current.get(id), up = el.parentElement!.closest<HTMLElement>('[data-folder]'), d = before === undefined ? 0 : before - now
      seen.set(id, now); by.set(el, d)
      const own = d - ((up && by.get(up)) ?? 0)
      if (!still && useDrag.getState().now && Math.abs(own) > 1) el.animate([{ transform: `translateY(${own}px)` }, { transform: 'none' }], { id: 'glide', duration: knob('glide'), easing: 'cubic-bezier(.2, .9, .3, 1)' })
    }
    was.current = seen
  }, [JSON.stringify(rows)])
  return list
}

/** Who's in a watchroom or radio, right below it. */
function Inside({ block }: { block: Block }) {
  const room = useRooms(s => s.rooms[block.config.room]), people = room?.members.filter(m => room.here.includes(m.id)) ?? []
  return people.length > 0 && <ul className="inside">{people.slice(0, knob('people-inside')).map(u => <li key={u.id}><Avatar user={u} size={20} />{called(u)}</li>)}{people.length > knob('people-inside') && <li className="dim">and {people.length - knob('people-inside')} more</li>}</ul>
}
function BlockRow({ block, group }: { block: Block; group?: string }) {
  const on = useApp(s => s.at.kind === 'block' && s.at.id === block.id), { icon: Icon } = registry[block.type], carried = useDrag(s => s.now?.id === block.id), hold = useDrag(s => s.now?.hold === block.id)
  return (
    <li className={`${carried ? 'lifted' : ''} ${hold ? 'waits' : ''}`} data-seat={block.id} data-in={group}>
      <button type="button" className="row-btn" data-spring aria-current={on} onPointerDown={e => grab(e, block.id, false)} style={{ '--hold': `${knob('group-hold')}ms`, ...(block.accent ? { '--hue': hueOf(block.accent) } : {}) } as object}
        onClick={() => open({ kind: 'block', id: block.id })} onContextMenu={e => offer(e, blockItems(block))}><Icon size={18} /><span>{block.title || meta[block.type].name}</span>{hold && <small>Hold to group</small>}</button>
      {(block.type === 'room' || block.type === 'radio') && <Inside block={block} />}
    </li>
  )
}
function Folder({ row }: { row: Row }) {
  const mat = useBoard(s => s.blocks[row.id]), blocks = useBoard(s => s.blocks), naming = useBoard(s => s.naming === row.id), shut = useApp(s => s.shut.includes(row.id)), carried = useDrag(s => s.now?.id === row.id)
  const name = mat ? nameOf(mat) : 'New group', rename = () => useBoard.setState({ naming: row.id }), done = (v: string) => { if (mat && v.trim() !== (mat.title ?? '')) updateBlock(row.id, { title: v.trim().slice(0, 60) || undefined }, true); useBoard.setState({ naming: null }) }
  return (
    <li className={`app-folder ${carried ? 'lifted' : ''} ${mat ? '' : 'newborn'}`} data-folder={row.id} style={mat?.accent ? { '--hue': hueOf(mat.accent) } as object : undefined}>
      <div className="folder-head" data-seat={row.id} data-kind="head">{naming && mat
        ? <input className="naming" autoFocus defaultValue={mat.title ?? ''} placeholder="Name of the group" maxLength={60} aria-label="Name of the group" onBlur={e => done(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') useBoard.setState({ naming: null }) }} />
        : <button type="button" className="row-btn" data-spring aria-expanded={!shut} onPointerDown={e => grab(e, row.id, true)} onClick={() => fold(row.id)} onDoubleClick={rename}
          onContextMenu={e => mat && offer(e, [{ label: 'Rename group', icon: Pencil, run: rename }, { label: 'Ungroup', icon: Ungroup, run: () => removeGroup(row.id, false) }, !mat.config.lock && { label: 'Remove with its blocks', icon: Trash2, danger: true, run: () => removeGroup(row.id, true) }])}>{shut ? <ChevronRight size={14} /> : <ChevronDown size={14} />}<span>{name}</span><small>{row.in!.length}</small></button>}</div>
      {!shut && <ul>{row.in!.map(id => blocks[id] && <BlockRow key={id} block={blocks[id]} group={row.id} />)}</ul>}
      <i data-seat={row.id} data-kind="tail" />
    </li>
  )
}

export function Blocks({ name, add, none }: { name: string; add: { label: string; run: () => void }; none: ReactNode }) {
  const blocks = useBoard(s => s.blocks), draft = useDrag(s => s.now?.rows), rows = draft ?? rowsOf(blocks), list = useGliding(rows)
  return <Part id="blocks" name={name} add={add}><ul className="app-blocks" ref={list}>{rows.map(r => (r.in ? <Folder key={r.id} row={r} /> : blocks[r.id] && <BlockRow key={r.id} block={blocks[r.id]} />))}</ul>{!rows.length && none}</Part>
}
