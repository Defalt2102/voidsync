/** Ctrl+K: jumps to any block, chat, friend or board, adds blocks, and does what the menus do. */
import { knob } from '../lib/knobs.ts'
import { words } from '../lib/note.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AppWindow, Bell, Cable, Heart, LayoutGrid, LayoutDashboard, LayoutTemplate, Maximize, Moon, PanelsTopLeft, Plus, ScanSearch, Search, Sparkles, Sun, Undo2, UserRound, UsersRound, type LucideIcon } from 'lucide-react'
import { meta } from '../blocks/meta.ts'
import { registry } from '../blocks/registry.ts'
import type { Block } from '../../../shared/types.ts'
import { errorText } from '../lib/api.ts'
import { useOverlay } from '../lib/overlay.ts'
import { inApp, setView } from '../state/app.ts'
import { PHONE } from '../lib/phone.ts'
import { showProfile } from './FullProfile.tsx'
import { addBlock, allBoards, AWAY, boardOf, everything, fit, flyTo, isStacked, offered, showChat, switchBoard, takeBack, tidy, useBoard } from '../state/board.ts'
import { undo } from '../state/history.ts'
import { tiers } from '../state/tiers.ts'
import { countdowns, drawings, games } from '../state/joints.ts'
import { useLists } from '../state/lists.ts'
import { useRooms } from '../state/rooms.ts'
import { toggleTheme, useSession } from '../state/session.ts'
import { openDm, titleOf, useSocial } from '../state/social.ts'
import { openProfile, toast, useUI } from '../state/ui.ts'
import { Avatar } from './ui.tsx'
import './quick-search.css'

interface Hit { id: string; label: string; detail?: string; kind: string; icon?: LucideIcon; face?: { displayName: string; hue: number; avatar: string | null }; /** Other words that find it. */ also?: string; run: () => unknown }
const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
/** Every word has to be in there. What starts with it comes first. */
function rank(h: Hit, words: string[], whole: string) {
  const label = fold(h.label), all = `${label} ${fold(h.detail ?? '')} ${fold(h.also ?? '')} ${fold(h.kind)}`
  if (!words.every(w => all.includes(w))) return 0
  return label.startsWith(whole) ? 4 : label.split(/\s+/).some(p => p.startsWith(words[0])) ? 3 : words.every(w => label.includes(w)) ? 2 : 1
}
function detailOf(b: Block, me: number) {
  const c = b.config
  if (b.type === 'chat') { const chat = useSocial.getState().conversations.find(x => x.id === c.open); return chat && titleOf(chat, me) }
  if (b.type === 'checklist') return useLists.getState().lists[c.list]?.name
  if (b.type === 'draw' || b.type === 'countdown' || b.type === 'guess' || b.type === 'tiers') return ({ draw: drawings, countdown: countdowns, guess: games, tiers }[b.type].use.getState().all as Record<number, { name: string }>)[c.id]?.name
  if (b.type === 'room' || b.type === 'radio') return useRooms.getState().rooms[c.room]?.name
  if (b.type === 'note') return words(String(c.text ?? '')).slice(0, 60)
  if (b.type === 'character') return c.name ? String(c.name) : undefined
  if (b.type === 'danbooru' || b.type === 'gelbooru' || b.type === 'pixiv') return c.artist?.name ?? (c.mode === 'tags' ? c.tags?.join(' ') : undefined)
}
type Act = [string, LucideIcon, () => unknown]
function hits(): Hit[] {
  const { board } = useBoard.getState(), boards = allBoards(), { conversations, friends } = useSocial.getState(), me = useSession.getState().me!, dark = useSession.getState().theme === 'dark'
  const ui = (p: Partial<ReturnType<typeof useUI.getState>>) => () => useUI.setState(p)
  const goto = (b: Block) => () => { if (boardOf(b) === AWAY) return takeBack(b.id); if (!b.config.pin && boardOf(b) !== board) switchBoard(boardOf(b)); setTimeout(() => flyTo(b), 30) }
  const where = (b: Block) => (boardOf(b) === AWAY ? 'put away' : boards.length > 1 ? boards.find(x => x.id === boardOf(b))?.name : undefined)
  return [
    ...Object.values(everything()).sort((a, b) => Number(boardOf(b) === board) - Number(boardOf(a) === board) || b.z - a.z).map((b): Hit => ({ id: b.id, kind: 'Your blocks', label: b.title || meta[b.type].name, also: meta[b.type].name, detail: [detailOf(b, me.id), where(b)].filter(Boolean).join(', '), icon: registry[b.type].icon as LucideIcon, run: goto(b) })),
    ...conversations.map((c): Hit => { const other = c.type === 'dm' && c.members.find(m => m.id !== me.id); return { id: `c${c.id}`, kind: 'Chats', label: titleOf(c, me.id), also: other ? other.username : '', ...(other ? { face: other } : { icon: UsersRound }), run: () => showChat(c.id) } }),
    ...friends.filter(f => !conversations.some(c => c.type === 'dm' && c.members.some(m => m.id === f.id))).map((f): Hit => ({ id: `f${f.id}`, kind: 'Friends', label: f.displayName, also: f.username, face: f, run: () => openDm(f.id).then(showChat, e => toast(errorText(e))) })),
    ...(boards.length > 1 ? boards.filter(b => b.id !== board).map((b): Hit => ({ id: `b${b.id}`, kind: 'Boards', label: b.name, icon: LayoutDashboard, run: () => switchBoard(b.id) })) : []),
    ...offered().filter(t => !isStacked() || (t !== 'group' && t !== 'chat')).map((t): Hit => ({ id: `n${t}`, kind: 'Add a block', label: meta[t].name, detail: meta[t].blurb, also: `new add ${meta[t].also ?? ''}`, icon: Plus, run: () => addBlock(t) })),
    ...offered().flatMap((t): Hit[] => { const { or, name, also } = meta[t]; return or ? [{ id: `o${t}`, kind: 'Add a block', label: `${name}, ${or.name.toLowerCase()}`, detail: or.blurb, also: `new add ${also ?? ''}`, icon: Plus, run: () => addBlock(t, or.config, null, or) }] : [] }),
    ...([...(isStacked() ? [] : [['Tidy up', LayoutGrid, tidy], ['Show everything', Maximize, fit]] as Act[]), ...(matchMedia(PHONE).matches ? [] : [[inApp() ? 'Back to the canvas' : 'Application mode', PanelsTopLeft, () => setView(inApp() ? 'canvas' : 'app')]] as Act[]), ['Find a picture’s source', ScanSearch, ui({ source: true })], ['Your full profile', UserRound, () => showProfile(me)], ['Undo', Undo2, undo], ['Templates', LayoutTemplate, ui({ templates: true })], ['What arrows can do', Cable, ui({ wires: true })], [dark ? 'Use light theme' : 'Use dark theme', dark ? Sun : Moon, () => toggleTheme(new DOMRect(innerWidth / 2, 120))], ['Following', Heart, ui({ panel: 'follows' })], ['First steps', Sparkles, ui({ welcome: true })], ['What you missed', Bell, ui({ panel: 'bell' })], ['Get VoidSync as an app', AppWindow, () => openProfile('app')], ['Your profile', UserRound, ui({ panel: 'profile' })], ['What’s new', Sparkles, ui({ notes: true })]] as const)
      .map(([label, icon, run]): Hit => ({ id: label, kind: 'Actions', label, icon, run })),
  ]
}

export function QuickSearch() {
  const open = useUI(s => s.search), dialog = useRef<HTMLDialogElement>(null), close = () => useUI.setState({ search: false })
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      const { search } = useUI.getState()
      if (search || !document.querySelector('dialog[open], dialog:popover-open')) useUI.setState({ search: !search, voidOpen: false })
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  useOverlay(dialog, open, close)
  return <dialog ref={dialog} className="quick" aria-label="Quick search" onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === e.currentTarget) close() }}>{open && <Finder onDone={close} />}</dialog>
}
function Finder({ onDone }: { onDone: () => void }) {
  const [q, setQ] = useState(''), [at, setAt] = useState(0), [all] = useState(hits), list = useRef<HTMLDivElement>(null), box = useRef<HTMLInputElement>(null)
  useEffect(() => box.current!.focus(), [])
  const found = useMemo(() => {
    const whole = fold(q.trim()), words = whole.split(/\s+/).filter(Boolean)
    if (!words.length) return all.filter(h => h.kind !== 'Actions')
    return all.map(h => ({ h, n: rank(h, words, whole) })).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, knob('search-results')).map(x => x.h)
  }, [q, all])
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }) }, [at])
  // Closed first: some of them open something of their own.
  const go = (h?: Hit) => { if (h) { onDone(); setTimeout(() => void h.run()) } }
  return (
    <div className="quick-box">
      <label className="row"><Search size={18} /><input ref={box} data-first value={q} placeholder="Jump to a block, chat or friend, or add something" aria-label="Quick search" role="combobox" aria-expanded aria-controls="quick-hits" autoComplete="off" spellCheck={false}
        onChange={e => { setQ(e.target.value); setAt(0) }}
        onKeyDown={e => {
          const n = found.length
          if (e.key === 'ArrowDown' && n) setAt((at + 1) % n); else if (e.key === 'ArrowUp' && n) setAt((at - 1 + n) % n)
          else if (e.key === 'Enter' && !e.nativeEvent.isComposing) go(found[at]); else return
          e.preventDefault()
        }} /><kbd>Esc</kbd></label>
      <div className="scroll" id="quick-hits" role="listbox" ref={list}>
        {found.map((h, i) => <div key={h.id}>
          {h.kind !== found[i - 1]?.kind && <span className="label">{h.kind}</span>}
          <button type="button" role="option" tabIndex={-1} aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => go(h)}>
            {h.face ? <Avatar user={h.face} size={22} /> : h.icon && <h.icon size={17} />}<b>{h.label}</b>{h.detail && <small>{h.detail}</small>}</button></div>)}
        {!found.length && <p className="dim">Nothing matches.</p>}
      </div>
    </div>
  )
}
