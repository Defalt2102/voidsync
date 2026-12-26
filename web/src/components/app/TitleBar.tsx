/** The thin bar on top: where you are, and what's for all of VoidSync. */
import { Bell, Heart, Moon, Search, Shield, Sun } from 'lucide-react'
import type { Conversation } from '../../../../shared/types.ts'
import { meta } from '../../blocks/meta.ts'
import { registry } from '../../blocks/registry.ts'
import { GroupFace } from '../../blocks/chat/GroupFace.tsx'
import { upTo99 } from '../../lib/crowd.ts'
import { useApp } from '../../state/app.ts'
import { useBoard } from '../../state/board.ts'
import { useUnseen } from '../../state/notices.ts'
import { toggleTheme, useSession } from '../../state/session.ts'
import { titleOf } from '../../state/social.ts'
import { useUI } from '../../state/ui.ts'
import { RenewButton } from '../Renew.tsx'
import { Avatar, IconButton } from '../ui.tsx'

export function TitleBar({ group, chat }: { group: Conversation | null; chat?: Conversation }) {
  const me = useSession(s => s.me!), theme = useSession(s => s.theme), demo = useSession(s => s.features.demo), closed = useSession(s => s.features.maintenance), online = useUI(s => s.online), missed = useUnseen()
  const at = useApp(s => s.at), block = useBoard(s => (at.kind === 'block' ? s.blocks[at.id] : undefined)), other = chat?.type === 'dm' ? chat.members.find(m => m.id !== me.id) : undefined
  const Icon = block && registry[block.type].icon, toggle = (panel: 'follows' | 'admin' | 'bell') => useUI.setState(s => ({ panel: s.panel === panel ? null : panel, section: null }))
  const name = group && !chat ? group.name : chat ? titleOf(chat, me.id) : block ? block.title || meta[block.type].name : at.kind === 'friends' ? 'Friends' : 'VoidSync'
  return (
    <header className="app-title">
      <span className="tags">{demo && <em title="Everything in the feeds is generated">Demo data</em>}{!online && <em className="warn" role="status">Reconnecting…</em>}{me.admin && closed && <em className="warn" role="status">Closed for maintenance</em>}</span>
      <p>{group ? <GroupFace chat={group} size={18} /> : other ? <Avatar user={other} size={18} /> : Icon ? <Icon size={15} /> : <img src="/logo.svg" alt="" />}<b>{name}</b></p>
      <nav aria-label="Main">
        <RenewButton />
        <IconButton label="Quick search (Ctrl+K)" onClick={() => useUI.setState({ search: true })}><Search size={16} /></IconButton>
        <IconButton label="Following" onClick={() => toggle('follows')}><Heart size={16} /></IconButton>
        <IconButton label={missed ? `What you missed, ${missed} new` : 'What you missed'} onClick={() => toggle('bell')}><Bell size={16} />{missed > 0 && <b className="badge" key={missed}>{upTo99(missed)}</b>}</IconButton>
        <IconButton label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} onClick={e => toggleTheme(e.currentTarget.getBoundingClientRect())}>{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</IconButton>
        {me.admin && <IconButton label="Admin" onClick={() => toggle('admin')}><Shield size={16} /></IconButton>}
      </nav>
    </header>
  )
}
