import { useState } from 'react'
import { Paintbrush, Puzzle, UserPlus } from 'lucide-react'
import { useCompanion } from '../lib/companion.ts'
import { browser } from '../lib/pack.ts'
import { welcomed } from '../lib/welcome.ts'
import { showChat } from '../state/board.ts'
import { useInApp } from '../state/app.ts'
import { useSession } from '../state/session.ts'
import { openProfile, useUI } from '../state/ui.ts'
import { ChooseLook } from './ChooseLook.tsx'
import { usePhone } from './Phone.tsx'
import { basics } from './showcase/basics.tsx'
import { Tour } from './Tour.tsx'

export default function Steps() {
  const phone = usePhone(), app = useInApp(), [chosen, choose] = useState(false), companion = useCompanion(s => !!s.version), alone = useSession(s => s.features.demo || s.features.serverFeeds)
  const leave = (then: () => void) => () => { welcomed(); then() }
  const pages = basics.filter(p => (!p.on || p.on === (phone ? 'phone' : app ? 'app' : 'desk') || (app && p.both)) && (p.id !== 'companion' || (!alone && !!browser())))
  if (!phone && !chosen) return <ChooseLook onDone={() => choose(true)} onClose={welcomed} />
  return <Tour title="Welcome to VoidSync" intro="A place for art, streams and friends that you put together yourself. The basics take about a minute." onClose={welcomed}
    groups={[{ name: 'The basics', pages: pages.filter(p => !p.warm) }, { name: 'Good to know', pages: pages.filter(p => p.warm) }]}
    action={p => p.id === 'friends' ? <button className="btn" onClick={leave(() => showChat())}><UserPlus size={16} />Open the chat</button>
      : p.id === 'look' ? <button className="btn" onClick={leave(() => openProfile())}><Paintbrush size={16} />Choose a theme</button>
        : p.id === 'companion' && !companion ? <button className="btn" onClick={leave(() => useUI.setState({ guide: true }))}><Puzzle size={16} />Set it up</button> : null} />
}
