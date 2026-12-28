/** What a profile can hold. What there is: `ProfileWidget` in shared/types.ts and server/profiles.ts. */
import { useEffect, useMemo, useState, type HTMLAttributes, type ReactNode } from 'react'
import { Check, Clapperboard, Gamepad2, Images, Music, Pencil, Play, Text, Trash2, type LucideIcon } from 'lucide-react'
import type { Art, Profile, ProfileWidget, SiteArt } from '../../../../shared/types.ts'
import { Picture } from '../../blocks/activity.tsx'
import { Seek } from '../../blocks/chat/Seek.tsx'
import { get } from '../../lib/api.ts'
import { useRemoteImage } from '../../lib/remoteImage.ts'
import { fits } from '../../lib/crowd.ts'
import { fromSite } from '../../lib/star.ts'
import { relative, useNow } from '../../lib/time.ts'
import { playVideo } from '../../state/board.ts'
import { useLibrary } from '../../state/library.ts'
import { useProfile } from '../FullProfile.tsx'
import { IconButton } from '../ui.tsx'

type Kind = ProfileWidget['kind']
const KINDS: Record<Kind, { name: string; what: string; icon: LucideIcon; fresh: () => object }> = {
  art: { name: 'Favourite artworks', what: 'Up to 8 from your collection', icon: Images, fresh: () => ({ title: '', arts: [] }) },
  watching: { name: 'Watching right now', what: 'Fills itself from your watchlist', icon: Clapperboard, fresh: () => ({}) },
  listening: { name: 'Last on the radio', what: 'The song you hear, or heard last', icon: Music, fresh: () => ({}) },
  game: { name: 'Favourite game', what: 'With a few words about it', icon: Gamepad2, fresh: () => ({ name: '', text: '', image: null }) },
  text: { name: 'Text', what: 'Anything you want to say', icon: Text, fresh: () => ({ title: '', text: '' }) },
}
export function AddWidget({ has, onAdd, onClose }: { has: ProfileWidget[]; onAdd: (w: ProfileWidget) => void; onClose: () => void }) {
  // These two show the same each time.
  const left = (Object.keys(KINDS) as Kind[]).filter(k => (k !== 'watching' && k !== 'listening') || !has.some(w => w.kind === k))
  return <div className="new-widget"><ul className="categories">{left.map(k => { const { name, what, icon: Icon, fresh } = KINDS[k]; return <li key={k}><button type="button" onClick={() => onAdd({ id: Math.random().toString(36).slice(2, 10), kind: k, ...fresh() } as ProfileWidget)}><Icon size={20} /><span><b>{name}</b><small>{what}</small></span></button></li> })}</ul><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
}
const empty = (w: ProfileWidget) => (w.kind === 'art' ? !w.arts.length : w.kind === 'game' ? !w.name : w.kind === 'text' ? !w.title && !w.text : false)

export function WidgetBox({ w, p, mine, onChange, onRemove, drag }: { w: ProfileWidget; p: Profile | null; mine: boolean; onChange: (w: ProfileWidget) => void; onRemove: () => void; drag?: HTMLAttributes<HTMLElement> }) {
  const [editing, setEditing] = useState(mine && empty(w)), { name, icon: Icon } = KINDS[w.kind], can = w.kind !== 'watching' && w.kind !== 'listening'
  if (!mine && (empty(w) || (w.kind === 'watching' && !p?.shows.length) || (w.kind === 'listening' && !p?.heard))) return null
  return (
    <article className={`pw is-${w.kind}`} {...(editing ? {} : drag)}>
      <header><Icon size={16} /><h3>{('title' in w && w.title) || name}</h3>{mine && <>{can && <IconButton label={editing ? 'Done' : 'Change'} onClick={() => setEditing(!editing)}>{editing ? <Check size={16} /> : <Pencil size={14} />}</IconButton>}<IconButton label="Remove" onClick={onRemove}><Trash2 size={14} /></IconButton></>}</header>
      {editing ? <Editor w={w} onChange={n => { onChange(n); setEditing(false) }} /> : <Shown w={w} p={p} mine={mine} />}
    </article>
  )
}
function Shown({ w, p, mine }: { w: ProfileWidget; p: Profile | null; mine: boolean }): ReactNode {
  const now = useNow()
  if (w.kind === 'art') return w.arts.length ? <div className="arts">{w.arts.map(a => <Picture key={a.key} art={a} />)}</div> : <p className="dim">Choose artworks with the pencil.</p>
  if (w.kind === 'text') return <p className="words">{w.text}</p>
  if (w.kind === 'game') return <div className="game"><Cover src={w.image} /><div><b>{w.name || 'Which one?'}</b>{w.text && <p>{w.text}</p>}</div></div>
  if (w.kind === 'watching') return p?.shows.length ? <ul className="shows">{p.shows.map(s => <li key={s.title}><Cover src={s.cover} /><span><b>{s.title}</b><small>{s.episode ? `Episode ${s.episode}${s.total ? ` of ${s.total}` : ''}` : 'Just started'}</small>{!!s.total && <i style={{ '--part': s.episode / s.total } as object} />}</span></li>)}</ul> : mine && p ? <p className="dim">Mark a show as watching on your watchlist, and it’s here.</p> : null
  return p?.heard ? <div className="song"><span><b>{p.heard.title}</b><small>{now - p.heard.at < 60_000 ? 'Right now' : relative(p.heard.at, now)}</small></span>{p.heard.url && <button type="button" className="btn" onClick={() => { const { url } = p.heard!; useProfile.setState({ open: null }); playVideo(url) }}><Play size={14} />Play</button>}</div> : mine && p ? <p className="dim">The next song you hear on a radio here shows up.</p> : null
}
function Cover({ src }: { src: string | null }) { return src ? <img src={src} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" onError={e => { e.currentTarget.hidden = true }} /> : null }

function Editor({ w, onChange }: { w: ProfileWidget; onChange: (w: ProfileWidget) => void }): ReactNode {
  const [d, set] = useState(w)
  const save = <div className="row"><button type="button" className="btn primary" onClick={() => onChange(d)}>Save</button></div>
  if (d.kind === 'text') return <div className="field"><input value={d.title} maxLength={60} placeholder="Title" aria-label="Title" onChange={e => set({ ...d, title: e.target.value })} /><textarea value={d.text} maxLength={600} rows={4} placeholder="What people should know" aria-label="Text" onChange={e => set({ ...d, text: e.target.value })} />{save}</div>
  if (d.kind === 'game') return <GamePick d={d} set={set}>{save}</GamePick>
  if (d.kind === 'art') return <ArtPick d={d} set={set}>{save}</ArtPick>
  return null
}
type Of<K extends Kind> = Extract<ProfileWidget, { kind: K }>
function GamePick({ d, set, children }: { d: Of<'game'>; set: (w: ProfileWidget) => void; children: ReactNode }) {
  const [found, setFound] = useState<{ name: string; image: string | null }[]>([]), [picked, setPicked] = useState(!!d.image)
  useEffect(() => {
    const q = d.name.trim()
    if (picked || q.length < 2) return setFound([])
    let on = true
    const t = setTimeout(() => get<typeof found>(`/outside/steam/find?q=${encodeURIComponent(q)}`).then(f => on && setFound(f), () => {}), 350)
    return () => { on = false; clearTimeout(t) }
  }, [d.name, picked])
  return <div className="field"><input value={d.name} maxLength={80} placeholder="Name of the game" aria-label="Name of the game" onChange={e => { setPicked(false); set({ ...d, name: e.target.value, image: null }) }} />
    {found.length > 0 && <ul className="games">{found.map(g => <li key={g.name}><button type="button" onClick={() => { setPicked(true); setFound([]); set({ ...d, name: g.name.slice(0, 80), image: g.image }) }}><Cover src={g.image} />{g.name}</button></li>)}</ul>}
    <textarea value={d.text} maxLength={300} rows={2} placeholder="Why you like it, or your name there" aria-label="About it" onChange={e => set({ ...d, text: e.target.value })} />{children}</div>
}
function ArtPick({ d, set, children }: { d: Of<'art'>; set: (w: ProfileWidget) => void; children: ReactNode }) {
  const saves = useLibrary(s => s.saves), [q, setQ] = useState(''), [most, setMost] = useState(60)
  // People's own pictures can't be loaded by anyone else.
  const all = useMemo(() => saves.filter((a): a is SiteArt => fromSite(a) && (!q || fits(q, a.title, a.artist, a.tags.join(' ')))), [saves, q])
  const toggle = (a: SiteArt) => set({ ...d, arts: d.arts.some(x => x.key === a.key) ? d.arts.filter(x => x.key !== a.key) : d.arts.length < 8 ? [...d.arts, a] : d.arts })
  return <div className="field"><input value={d.title} maxLength={60} placeholder="Favourite artworks" aria-label="Title" onChange={e => set({ ...d, title: e.target.value })} />
    {saves.length ? <><Seek value={q} onChange={setQ} label="Search your collection" /><div className="pick-arts" onScroll={e => { const el = e.currentTarget; if (el.scrollHeight - el.scrollTop - el.clientHeight < 200) setMost(m => Math.min(all.length, m + 60)) }}>{all.slice(0, most).map(a => <button key={a.key} type="button" aria-pressed={d.arts.some(x => x.key === a.key)} aria-label={`${a.title} by ${a.artist}`} onClick={() => toggle(a)}><Thumb art={a} />{d.arts.some(x => x.key === a.key) && <Check size={16} />}</button>)}</div><small>{d.arts.length} of 8 chosen</small></> : <p className="dim">Save artworks with the star first. They’re picked from your collection.</p>}{children}</div>
}
function Thumb({ art }: { art: Art }) { const { src, onError } = useRemoteImage(art.thumb); return <img src={src} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" onError={onError} /> }
