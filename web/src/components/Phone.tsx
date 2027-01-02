/**
 * VoidSync on a phone: one block fills the screen, swiping brings the next. Boards, chats, new blocks, what you missed and you are at the bottom.
 * There's no top bar: search is beside the names of the blocks, and Following and Admin are in your profile (`Extra`).
 * Nothing about the layout is saved, so the canvas on a computer stays as it was arranged. The looks are in styles/phone.css.
 */
import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Bell, ChevronRight, DoorOpen, Heart, LayoutDashboard, LayoutTemplate, MessageCircle, MoreHorizontal, Pencil, Plus, Search, Shield, Trash2, X } from 'lucide-react'
import { meta } from '../blocks/meta.ts'
import { registry, type ViewType } from '../blocks/registry.ts'
import type { Block } from '../../../shared/types.ts'
import { upTo99 } from '../lib/crowd.ts'
import { offer, openMenu } from '../lib/menu.ts'
import { hideWhileReading } from '../lib/reading.ts'
import { addBoard, allBoards, PHONE, removeBoard, renameBoard, switchBoard, useBoard } from '../state/board.ts'
import { useUnseen } from '../state/notices.ts'
import { useSession } from '../state/session.ts'
import { useUnread } from '../state/social.ts'
import { useUI } from '../state/ui.ts'
import { SharedList } from './Shared.tsx'
import { Boundary } from './Boundary.tsx'
import { RenewButton } from './Renew.tsx'
import { modeItems } from './TopBar.tsx'
import { Avatar, IconButton } from './ui.tsx'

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
  // Anew for every board and list of blocks, so the names are back then.
  useEffect(() => hideWhileReading(document.querySelector<HTMLElement>('.viewport')!), [board, ids])
  useEffect(() => { document.querySelector('.viewport')!.scrollTo({ left: 0, behavior: 'instant' }) }, [board])
  useEffect(() => { const b = bar.current?.querySelector<HTMLElement>('[aria-current=true]'); if (b) bar.current!.scrollTo({ left: b.offsetLeft - (bar.current!.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' }) }, [at])
  return <nav className="block-strip" aria-label="Blocks on this board" ref={bar}>{list.map(b => { const { icon: Icon } = registry[b.type]; return (
    <button key={b.id} type="button" aria-current={b.id === at} onClick={() => document.querySelector(`[data-block="${b.id}"]`)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })}><Icon size={15} />{b.title || meta[b.type].name}</button>) })}</nav>
}

/** What has no place of its own at the bottom, in your profile. */
export function Extra() {
  const admin = useSession(s => !!s.me?.admin)
  return usePhone() ? <ul className="categories">
    <li><button type="button" onClick={() => useUI.setState({ panel: 'follows' })}><Heart size={20} /><span><b>Following</b><small>Artists, tags and channels</small></span><ChevronRight size={18} /></button></li>
    {admin && <li><button type="button" onClick={() => useUI.setState({ panel: 'admin' })}><Shield size={20} /><span><b>Admin</b><small>People and the server</small></span><ChevronRight size={18} /></button></li>}
  </ul> : null
}

/** What's wrong, in a line above the bottom bar. A phone that wakes up is offline for a moment, which isn't worth a word. */
function Trouble() {
  const online = useUI(s => s.online), closed = useSession(s => !!s.me?.admin && s.features.maintenance), [lost, setLost] = useState(false)
  useEffect(() => { if (online) return setLost(false); const t = setTimeout(() => setLost(true), 1500); return () => clearTimeout(t) }, [online])
  return lost || closed ? <p className="phone-trouble" role="status">{lost ? 'Reconnecting…' : 'Closed for maintenance'}</p> : null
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
  return <section className="phone-sheet block-chat" aria-label="Chats"><Boundary><Suspense fallback={null}><View block={ME} config={chat} setConfig={c => useUI.setState(s => ({ chat: { ...s.chat, open: null, ...c } }))} /></Suspense></Boundary></section>
}

export function Phone() {
  const board = useBoard(s => s.board), loaded = useBoard(s => s.loaded), places = useUI(s => s.places), chat = useUI(s => !!s.chat), panel = useUI(s => s.panel), unread = useUnread(), missed = useUnseen(), me = useSession(s => s.me)!, last = useRef<number | null>(null)
  const name = useBoard(s => [...s.boards, ...s.desks].find(b => b.id === board)?.name) ?? allBoards()[0].name
  useEffect(() => useUI.subscribe(s => { if (s.chat) last.current = s.chat.open }), [])
  // The panels end above the bottom bar, so the black hole can be tapped while one is open.
  useEffect(() => useUI.subscribe((s, was) => { if (s.voidOpen && !was.voidOpen && s.panel) useUI.setState({ panel: null }) }), [])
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
  // One thing at a time: a tap on what's open closes it.
  const go = (to: Partial<ReturnType<typeof useUI.getState>>) => useUI.setState({ places: false, chat: null, panel: null, section: null, voidOpen: false, ...to })
  const boards = places && !panel, chats = chat && !panel, mine = panel && panel !== 'bell'
  return <>
    <div className="phone-top"><IconButton label="Quick search" onClick={() => useUI.setState({ search: true })}><Search size={18} /></IconButton><Strip /><RenewButton /></div>
    <Trouble />
    {places && <Places />}{chat && <Chat />}
    <nav className="phone-nav" aria-label="Places">
      <button type="button" aria-expanded={boards} onClick={() => go({ places: !boards })}><LayoutDashboard size={21} /><span>{name}</span></button>
      <button type="button" aria-expanded={chats} aria-label={unread ? `Chats, ${unread} new` : 'Chats'} onClick={() => go({ chat: chats ? null : { open: last.current } })}><MessageCircle size={21} />{unread > 0 && <b className="badge">{unread > 99 ? '99+' : unread}</b>}<span>Chats</span></button>
      <i />
      <button type="button" aria-expanded={panel === 'bell'} data-new={missed || undefined} key={`bell-${missed > 0}`} aria-label={missed ? `What you missed, ${missed} new` : 'What you missed'} onClick={() => go({ panel: panel === 'bell' ? null : 'bell' })}><Bell size={21} />{missed > 0 && <b className="badge">{upTo99(missed)}</b>}<span>Missed</span></button>
      <button type="button" aria-expanded={!!mine} aria-label="Your profile" onClick={() => go({ panel: mine ? null : 'profile' })} onContextMenu={e => offer(e, modeItems(me.mode))}><Avatar user={me} online={me.mode === 'on' && !me.focus ? undefined : true} size={23} /><span>You</span></button>
    </nav>
  </>
}
