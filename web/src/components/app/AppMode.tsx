/** Application mode, laid out like the chat apps people know: groups on the far left, blocks and private messages beside them, what's open in the middle. State: state/app.ts, boards: places.ts. */
import { useEffect } from 'react'
import { springing } from '../../lib/spring.ts'
import { useSession } from '../../state/session.ts'
import { useApp } from '../../state/app.ts'
import { useBoard } from '../../state/board.ts'
import { useSocial } from '../../state/social.ts'
import { useUI } from '../../state/ui.ts'
import { NewGroup } from '../../blocks/chat/NewGroup.tsx'
import { Thread } from '../../blocks/chat/Thread.tsx'
import { Backdrop } from '../Backdrop.tsx'
import { ModeSwitch } from '../ModeSwitch.tsx'
import { useLooking } from '../Shared.tsx'
import { Panes } from './Pane.tsx'
import { People } from './People.tsx'
import { useMark } from '../../lib/mark.ts'
import { useGroup, useInStep } from './places.ts'
import { Rail } from './Rail.tsx'
import { Settings } from './Settings.tsx'
import { Side } from './Side.tsx'
import { Sidebar } from './Sidebar.tsx'
import { UserPanel } from './UserPanel.tsx'
import './app-mode.css'

export function AppMode() {
  useInStep(); useLooking(); useMark('app'); useEffect(springing, [])
  const { at, focus, side } = useApp(), group = useGroup(), me = useSession(s => s.me!.id), chats = useSocial(s => s.conversations), loaded = useBoard(s => s.loaded), settings = useUI(s => s.panel === 'profile')
  const chat = at.kind === 'chat' ? chats.find(c => c.id === at.id) : undefined, friends = () => useApp.setState({ at: { kind: 'friends' } })
  return (
    <div className={`app-mode at-${at.kind} ${chat && side ? 'has-side' : ''}`}>
      <Backdrop />
      <Rail group={group} />
      <Sidebar group={group} />
      <UserPanel />
      <main className="app-main">
        {loaded && <Panes />}
        {chat ? <Thread key={chat.id} chat={chat} focus={focus} onLeft={friends} />
          : at.kind === 'friends' ? <People />
            : at.kind === 'new' ? <section className="app-page"><h2>Your next group</h2><p className="dim">A group has its own chat, and blocks everyone in it shares.</p><NewGroup onDone={id => useApp.setState({ at: { kind: 'chat', id } })} /></section> : null}
      </main>
      {chat && side && <Side key={chat.id} chat={chat} other={chat.type === 'dm' ? chat.members.find(m => m.id !== me) : undefined} />}
      <ModeSwitch />
      {settings && <Settings />}
    </div>
  )
}
