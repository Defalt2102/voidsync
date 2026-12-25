/**
 * VoidSync on a phone: one block fills the screen, swiping brings the next. Boards, new blocks and chats are at the bottom.
 * Nothing about the layout is saved, so the canvas on a computer stays as it was arranged. The looks are in styles/phone.css.
 */
import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { DoorOpen, LayoutDashboard, LayoutTemplate, MessageCircle, MoreHorizontal, Pencil, Plus, Trash2, X } from 'lucide-react'
import { meta } from '../blocks/meta.ts'
import { registry, type ViewType } from '../blocks/registry.ts'
import type { Block } from '../../../shared/types.ts'
import { openMenu } from '../lib/menu.ts'
import { addBoard, allBoards, PHONE, removeBoard, renameBoard, switchBoard, useBoard } from '../state/board.ts'
import { useUnread } from '../state/social.ts'
import { useUI } from '../state/ui.ts'
import { News, SharedList } from './Shared.tsx'
import { Boundary } from './Boundary.tsx'
import { IconButton } from './ui.tsx'

const query = matchMedia(PHONE)
export const usePhone = () => useSyncExternalStore(f => { query.addEventListener('change', f); return () => query.removeEventListener('change', f) }, () => query.matches)
/** The order of the pages: as they're read on the canvas. The blocks' own `order` in the CSS is the same number. */
export const orderOf = (b: Block) => Math.round(b.y / 200) * 1000 + Math.round(b.x / 24)
/** Chats have a place of their own at the bottom, and groups are for the canvas. */
export const onPhone = (b?: Block) => !!b && b.type !== 'chat' && b.type !== 'group'

/** The names of the blocks. The one that's on the screen is marked, and a tap goes to another. */
function Strip() {
  const blocks = useBoard(s => s.blocks), board = useBoard(s => s.board), [at, setAt] = useState(''), bar = useRef<HTMLElement>(null)
  const list = useMemo(() => Object.values(blocks).filter(onPhone).sort((a, b) => orderOf(a) - orderOf(b)), [blocks]), ids = list.map(b => b.id).join()
  useEffect(() => {
    const view = document.querySelector<HTMLElement>('.viewport')!
    let raf = 0
    const look = () => { raf = 0; const mid = view.scrollLeft + view.clientWidth / 2; const it = [...view.querySelectorAll<HTMLElement>('.block')].find(n => n.offsetLeft <= mid && n.offsetLeft + n.offsetWidth >= mid - 24); if (it) setAt(it.dataset.block!) }
    const on = () => { raf ||= requestAnimationFrame(look) }
    look(); view.addEventListener('scroll', on, { passive: true })
    return () => { cancelAnimationFrame(raf); view.removeEventListener('scroll', on) }
  }, [ids])
  useEffect(() => { document.querySelector('.viewport')!.scrollTo({ left: 0, behavior: 'instant' }) }, [board])
  useEffect(() => { const b = bar.current?.querySelector<HTMLElement>('[aria-current=true]'); if (b) bar.current!.scrollTo({ left: b.offsetLeft - (bar.current!.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' }) }, [at])
  return <nav className="block-strip" aria-label="Blocks on this board" ref={bar}>{list.map(b => { const { icon: Icon } = registry[b.type]; return (
    <button key={b.id} type="button" aria-current={b.id === at} onClick={() => document.querySelector(`[data-block="${b.id}"]`)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })}><Icon size={15} />{b.title || meta[b.type].name}</button>) })}</nav>
}

function Places() {
  const boards = useBoard(s => s.boards), now = useBoard(s => s.board), [naming, setNaming] = useState<string | null>(null), close = () => useUI.setState({ places: false })
  return (
    <section className="phone-sheet" aria-label="Boards"><header><h2>Boards</h2><IconButton label="Close" onClick={close}><X size={20} /></IconButton></header>
      <div className="scroll">
        <ul className="desks">{boards.map((b, i) => <li key={b.id}>{naming === b.id
          ? <input autoFocus defaultValue={b.name} maxLength={30} aria-label="Name of the board" onBlur={e => { if (e.target.value.trim()) renameBoard(b.id, e.target.value.trim()); setNaming(null) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
          : <><button type="button" className="btn ghost" aria-current={b.id === now} onClick={() => { switchBoard(b.id); close() }}><LayoutDashboard size={16} /><span>{b.name}</span></button>
            <IconButton label={`More about ${b.name}`} onClick={e => openMenu(e.currentTarget, [{ label: 'Rename board', icon: Pencil, run: () => setNaming(b.id) }, { label: 'Let a guest look', icon: DoorOpen, run: () => useUI.setState({ guests: b.id, places: false }) }, i > 0 && { label: 'Delete board', icon: Trash2, more: [{ label: 'Delete it with its blocks', icon: Trash2, danger: true, run: () => removeBoard(b.id) }] }])}><MoreHorizontal size={18} /></IconButton></>}</li>)}</ul>
        <div className="row"><button type="button" className="btn" onClick={() => { if (addBoard()) close() }}><Plus size={16} />New board</button><button type="button" className="btn" onClick={() => useUI.setState({ templates: true, places: false })}><LayoutTemplate size={16} />Templates</button></div>
        <h3>Shared boards</h3><SharedList />
      </div></section>
  )
}

const ME: Block = { id: 'phone-chat', type: 'chat', x: 0, y: 0, w: 0, h: 0, z: 0, config: {} }
function Chat() {
  const chat = useUI(s => s.chat)!, { View } = registry[ME.type as ViewType]
  return <section className="phone-sheet talk block-chat" aria-label="Chats"><Boundary><Suspense fallback={null}><View block={ME} config={chat} setConfig={c => useUI.setState(s => ({ chat: { ...s.chat, open: null, ...c } }))} /></Suspense></Boundary></section>
}

export function Phone() {
  const board = useBoard(s => s.board), loaded = useBoard(s => s.loaded), places = useUI(s => s.places), chat = useUI(s => !!s.chat), unread = useUnread(), last = useRef<number | null>(null)
  const name = useBoard(s => [...s.boards, ...s.desks].find(b => b.id === board)?.name) ?? allBoards()[0].name
  useEffect(() => useUI.subscribe(s => { if (s.chat) last.current = s.chat.open }), [])
  // iPhones slide the keyboard over the page without telling the layout.
  useEffect(() => {
    const v = window.visualViewport
    if (!v) return
    const fit = () => document.documentElement.style.setProperty('--keys', `${v.scale > 1.01 ? 0 : Math.max(0, Math.round(innerHeight - v.height - v.offsetTop))}px`)
    v.addEventListener('resize', fit); v.addEventListener('scroll', fit)
    return () => { v.removeEventListener('resize', fit); v.removeEventListener('scroll', fit); document.documentElement.style.removeProperty('--keys') }
  }, [])
  useEffect(() => () => useUI.setState({ chat: null, places: false }), [])
  if (!loaded) return null
  return <>
    <Strip />
    {places && <Places />}{chat && <Chat />}
    <nav className="phone-nav" aria-label="Places">
      <button type="button" aria-expanded={places} onClick={() => useUI.setState({ places: !places, chat: null, voidOpen: false })}><LayoutDashboard size={21} /><News /><span>{name}</span></button>
      <i />
      <button type="button" aria-expanded={chat} aria-label={unread ? `Chats, ${unread} new` : 'Chats'} onClick={() => useUI.setState({ chat: chat ? null : { open: last.current }, places: false, voidOpen: false })}><MessageCircle size={21} />{unread > 0 && <b className="badge">{unread > 99 ? '99+' : unread}</b>}<span>Chats</span></button>
    </nav>
  </>
}
