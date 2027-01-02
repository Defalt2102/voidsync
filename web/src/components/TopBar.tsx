import { useEffect, useRef } from 'react'
import { Bell, BellOff, Circle, Clock3, Heart, type LucideIcon, LayoutGrid, Maximize, MessageCircle, Minus, Moon, Plus, Search, Shield, Sun } from 'lucide-react'
import { camera, fit, onCamera, showChat, tidy, zoomAt } from '../state/board.ts'
import { toggleTheme, updateMe, useSession } from '../state/session.ts'
import { useUnseen } from '../state/notices.ts'
import { useUnread } from '../state/social.ts'
import { useUI } from '../state/ui.ts'
import { Avatar, IconButton, modes } from './ui.tsx'
import { upTo99 } from '../lib/crowd.ts'
import { ModeSwitch } from './ModeSwitch.tsx'
import { RenewButton } from './Renew.tsx'
import { offer } from '../lib/menu.ts'
import type { Mode } from '../../../shared/types.ts'

const icons: Record<Mode, LucideIcon> = { on: Circle, away: Clock3, dnd: BellOff }
/** What your picture offers on a right-click, or when it's held. */
export const modeItems = (now: Mode) => (Object.keys(modes) as Mode[]).map(mode => ({ label: mode === now ? `${modes[mode]} (now)` : modes[mode], icon: icons[mode], run: () => updateMe({ mode }) }))

export function TopBar() {
  const me = useSession(s => s.me)!, theme = useSession(s => s.theme), demo = useSession(s => s.features.demo), closed = useSession(s => s.features.maintenance)
  const online = useUI(s => s.online)
  const unread = useUnread(), missed = useUnseen()
  const percent = useRef<HTMLSpanElement>(null)
  useEffect(() => { let was = 0; return onCamera(() => { const now = Math.round(camera.s * 100); if (percent.current && now !== was) percent.current.textContent = `${was = now}%` }) }, [])
  const zoom = (f: number) => zoomAt(innerWidth / 2, innerHeight / 2, f)
  const toggle = (panel: 'follows' | 'profile' | 'admin' | 'bell') => useUI.setState(s => ({ panel: s.panel === panel ? null : panel, section: null }))
  return (
    <>
      <div className="brand"><img src="/logo.svg" alt="" /><span>VoidSync</span>
        {demo && <em title="Everything in the feeds is generated">Demo data</em>}
        {!online && <em className="warn" role="status">Reconnecting…</em>}
        {me.admin && closed && <em className="warn" role="status">Closed for maintenance</em>}</div>
      <nav className="bar top" aria-label="Main">
        <RenewButton />
        <IconButton label="Quick search (Ctrl+K)" onClick={() => useUI.setState({ search: true })}><Search size={18} /></IconButton>
        <button className="btn ghost" onClick={() => toggle('follows')}><Heart size={17} /><span>Following</span></button>
        <IconButton className="to-chats-button" label={unread ? `Messages, ${unread} new` : 'Messages'} onClick={() => showChat()}><MessageCircle size={18} />{unread > 0 && <b className="badge" key={unread}>{unread > 99 ? '99+' : unread}</b>}</IconButton>
        <IconButton className="bell-button" data-new={missed || undefined} key={`bell-${missed > 0}`} label={missed ? `What you missed, ${missed} new` : 'What you missed'} onClick={() => toggle('bell')}><Bell size={18} />{missed > 0 && <b className="badge" key={missed}>{upTo99(missed)}</b>}</IconButton>
        <IconButton className="to-theme" label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} onClick={e => toggleTheme(e.currentTarget.getBoundingClientRect())}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</IconButton>
        {me.admin && <IconButton label="Admin" onClick={() => toggle('admin')}><Shield size={18} /></IconButton>}
        <button className="me" aria-label="Your profile" title="Your profile" onClick={() => toggle('profile')}
          onContextMenu={e => offer(e, modeItems(me.mode))}><Avatar user={me} online={me.mode === 'on' && !me.focus ? undefined : true} size={32} /></button>
      </nav>
      <div className="bar zoom" role="toolbar" aria-label="View">
        <button className="btn ghost" onClick={tidy} title="Pack all blocks neatly"><LayoutGrid size={16} />Tidy up</button>
        <IconButton label="Show everything" onClick={fit}><Maximize size={16} /></IconButton>
        <IconButton label="Zoom out" onClick={() => zoom(1 / 1.2)}><Minus size={16} /></IconButton>
        <span className="percent" ref={percent} />
        <IconButton label="Zoom in" onClick={() => zoom(1.2)}><Plus size={16} /></IconButton>
        <ModeSwitch />
      </div>
    </>
  )
}
