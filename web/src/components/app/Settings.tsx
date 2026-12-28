/** Settings in Application mode: one large window with everything on the left. What's on the pages is the same as in the panel of the canvas. */
import { useEffect, useRef, useState } from 'react'
import { CircleUserRound, Paintbrush, Search, X } from 'lucide-react'
import { fits } from '../../lib/crowd.ts'
import { useSession } from '../../state/session.ts'
import { openProfile, useUI, type Section } from '../../state/ui.ts'
import { Appearance } from '../Appearance.tsx'
import { showProfile } from '../FullProfile.tsx'
import { categories, You } from '../Profile.tsx'
import { Named } from '../flair/Named.tsx'
import { Avatar, IconButton } from '../ui.tsx'

/** Words someone may look for that aren't in the name. */
const ALSO: Partial<Record<Section, string>> = { looks: 'theme dark light colour accent background picture text size animations blocks corners see-through', connections: 'discord spotify x twitter pixiv youtube danbooru gelbooru key steam', notifications: 'sound ping message volume push', privacy: 'activity circles friends blocked explicit nsfw birthday sharing', account: 'password sign out log out', app: 'install windows android icon' }
export function Settings() {
  const me = useSession(s => s.me!), asked = useUI(s => s.section), [q, setQ] = useState(''), box = useRef<HTMLDivElement>(null), close = () => useUI.setState({ panel: null })
  const at = asked === null || asked === 'all' ? 'me' : asked
  const pages = [{ id: 'me', name: 'My profile', what: 'name picture status about colour', icon: CircleUserRound }, { id: 'looks', name: 'Appearance', what: '', icon: Paintbrush }, ...Object.entries(categories).map(([id, c]) => ({ id, name: c.name, what: c.what, icon: c.icon }))]
  const found = q ? pages.filter(p => fits(q, p.name, p.what, ALSO[p.id as Section] ?? '')) : pages, page = pages.find(p => p.id === at) ?? pages[0]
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
          <ul>{found.map(p => <li key={p.id}><button type="button" className="row-btn" aria-current={p.id === page.id} onClick={() => go(p.id)}><p.icon size={18} /><span>{p.name}</span></button></li>)}</ul>
          {!found.length && <p className="dim">Nothing is called that.</p>}
          <p className="dim about">VoidSync {__VERSION__}<br /><button className="link" onClick={() => useUI.setState({ notes: true })}>What’s new</button>, <button className="link" onClick={() => useUI.setState({ welcome: true, panel: null })}>first steps</button></p>
        </nav>
        <section><header><h2>{page.name}</h2><IconButton label="Close" onClick={close}><X size={20} /></IconButton></header>
          <div className="scroll" key={page.id}><div className="side-like">{page.id === 'me' ? <You apart /> : page.id === 'looks' ? <Appearance /> : categories[page.id as keyof typeof categories].show()}</div></div></section>
      </div>
    </div>
  )
}
