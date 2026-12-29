/** Settings in Application mode: one large window with everything on the left. What's on the pages is the same as in the panel of the canvas. */
import { useEffect, useRef, useState } from 'react'
import { CircleUserRound, Search, X } from 'lucide-react'
import { fits } from '../../lib/crowd.ts'
import { useSession } from '../../state/session.ts'
import { openProfile, useUI, type Section } from '../../state/ui.ts'
import { showProfile } from '../FullProfile.tsx'
import { You } from '../Profile.tsx'
import { About, findPages, settingsPages, SignOut } from '../SettingsPages.tsx'
import { Named } from '../flair/Named.tsx'
import { Avatar, IconButton } from '../ui.tsx'

export function Settings() {
  const me = useSession(s => s.me!), asked = useUI(s => s.section), [q, setQ] = useState(''), box = useRef<HTMLDivElement>(null), close = () => useUI.setState({ panel: null })
  const at = asked === null || asked === 'all' ? 'me' : asked
  const you = { id: 'me' as const, name: 'My profile', icon: CircleUserRound }, found = [...(fits(q, you.name, 'name picture status about colour banner') ? [you] : []), ...findPages(q).map(id => ({ id, name: settingsPages[id].name, icon: settingsPages[id].icon }))]
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open], :popover-open')) close() }
    box.current!.focus(); addEventListener('keydown', esc)
    return () => { removeEventListener('keydown', esc); before?.focus?.({ preventScroll: true }) }
  }, [])
  const go = (id: string) => openProfile(id === 'me' ? null : id as Section)
  return (
    <div className="app-settings" onPointerDown={e => { if (e.target === e.currentTarget) close() }}>
      <div ref={box} className="window" role="dialog" aria-label="Settings" tabIndex={-1}>
        <nav aria-label="Settings">
          <button type="button" className="who" onClick={() => showProfile(me, true)}><Avatar user={me} size={46} /><span><b><Named user={me} /></b><small>Edit full profile</small></span></button>
          <label className="seek"><Search size={15} /><input value={q} placeholder="Search" aria-label="Search settings" onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && found[0]) go(found[0].id) }} /></label>
          <ul>{found.map(p => <li key={p.id}><button type="button" className="row-btn" aria-current={p.id === at} onClick={() => go(p.id)}><p.icon size={18} /><span>{p.name}</span></button></li>)}</ul>
          {!found.length && <p className="dim">Nothing is called that.</p>}
          <SignOut /><About />
        </nav>
        <section><header><h2>{at === 'me' ? you.name : settingsPages[at].name}</h2><IconButton label="Close" onClick={close}><X size={20} /></IconButton></header>
          <div className="scroll" key={at}><div className="side-like">{at === 'me' ? <You apart /> : settingsPages[at].show()}</div></div></section>
      </div>
    </div>
  )
}
