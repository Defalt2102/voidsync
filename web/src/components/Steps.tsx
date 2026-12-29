/** What's in the first steps: the few basics, then one's own profile. The tips come only for those who ask. Pages: showcase/basics.tsx. */
import { useState } from 'react'
import { CircleUserRound, Paintbrush, Puzzle, UserPlus } from 'lucide-react'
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
  const phone = usePhone(), app = useInApp(), [chosen, choose] = useState(false), [tips, setTips] = useState(false), companion = useCompanion(s => !!s.version), alone = useSession(s => s.features.demo || s.features.serverFeeds)
  const leave = (then: () => void) => () => { welcomed(); then() }
  const pages = basics.filter(p => (!p.on || p.on === (phone ? 'phone' : app ? 'app' : 'desk') || (app && p.both)) && (p.id !== 'companion' || (!alone && !!browser()))), of = (part: string) => pages.filter(p => p.part === part)
  if (!phone && !chosen) return <ChooseLook onDone={() => choose(true)} onClose={welcomed} />
  if (tips) return <Tour key="tips" title="Good to know" intro="The tricks that are easy to miss." onClose={welcomed} groups={[{ name: 'Good to know', pages: of('tips') }]} />
  return <Tour title="Welcome to VoidSync" intro="A place for art, streams and friends that you put together yourself. This takes a minute." onClose={welcomed}
    groups={[{ name: 'The basics', pages: of('start') }, { name: 'Your profile', pages: of('you') }]}
    end={<button className="btn" onClick={() => setTips(true)}>More tips</button>}
    action={p => p.id === 'friends' ? <button className="btn" onClick={leave(() => showChat())}><UserPlus size={16} />Open the chat</button>
      : p.id === 'me-look' ? <button className="btn" onClick={leave(() => openProfile('looks'))}><Paintbrush size={16} />Choose a theme</button>
      : p.part === 'you' ? <button className="btn" onClick={leave(() => openProfile())}><CircleUserRound size={16} />Open my profile</button>
        : p.id === 'companion' && !companion ? <button className="btn" onClick={leave(() => useUI.setState({ guide: true }))}><Puzzle size={16} />Set it up</button> : null} />
}
