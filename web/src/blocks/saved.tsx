/** The collection: saved artworks, sorted into folders. Searching, duplicates and statistics are in saved/. */
import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { Folder as Closed, FolderHeart, FolderMinus, FolderOpen, FolderPlus, Pencil, Search as SearchIcon, Shield, ShieldCheck, SquareCheck, SquareX, Trash2, UserRound, UsersRound, Images, Wand, X } from 'lucide-react'
import type { Album, Art, Folder } from '../../../shared/types.ts'
import { Head, Manage, Share, Start, type Kit } from '../components/Joint.tsx'
import { IconButton, Segmented, Toggle } from '../components/ui.tsx'
import { api, errorText } from '../lib/api.ts'
import { ART, PIC, starsIn } from '../lib/drag.ts'
import { folderItem, offer, openMenu } from '../lib/menu.ts'
import { sift, type Pick } from '../lib/sift.ts'
import { newFolder, putInFolder, setSfw, useLibrary } from '../state/library.ts'
import { addAllToAlbum, createAlbum, deleteAlbum, joinAlbum, openArts, setAlbumSfw, takeFromAlbum, useAlbums } from '../state/albums.ts'
import { useSession } from '../state/session.ts'
import { toast } from '../state/ui.ts'
import { ArtWall, sizes, type Picking } from './ArtWall.tsx'
import type { BlockProps } from './registry.ts'
import { Search, type Panel } from './saved/Search.tsx'
import { Stats } from './saved/Stats.tsx'
import { useOver } from '../lib/over.ts'
import { Twins } from './saved/Twins.tsx'
import { Rules } from './saved/Rules.tsx'
import { Sort } from './saved/Sort.tsx'
import './feed.css'
import './saved.css'

/** What a block shows: a folder's id, a shared one's with an a before it, everything, or what's in no folder. */
type Place = number | 'all' | 'none' | `a${number}`
const albumOf = (p: Place) => (typeof p === 'string' && p[0] === 'a' && p !== 'all' ? +p.slice(1) : 0)
const kit: Kit<Album> = { noun: 'shared folder', path: 'albums', example: 'Wallpapers, references…', icon: FolderHeart, detail: a => `${a.count}`, create: createAlbum, join: joinAlbum, outgoing: album => ({ album }),
  closable: { button: 'Delete for everyone', yes: 'Delete it for everyone', what: 'What people saved in their own collections stays.' } }
const run = (p: Promise<unknown>) => void p.catch(e => toast(errorText(e)))

function put(arts: Art[], to: Place) {
  const { places, saved } = useLibrary.getState()
  if (albumOf(to)) return void addAllToAlbum(albumOf(to), arts)
  // Everything is in "All" already, so dropping there only saves.
  void putInFolder(to === 'all' ? arts.filter(a => !saved.has(a.key) || !places[a.key]) : arts, typeof to === 'number' ? to : null)
}
/** Takes artworks dropped on it, from this block or any other. */
function useDrop(take: (arts: Art[]) => void, off = false) {
  const { over, set: setOver, left } = useOver()
  // Its own artworks turn it off a moment after they were picked up, when they may already have been noticed.
  useEffect(() => { if (off) setOver(false) }, [off])
  return { over: over && !off, on: off ? {} : {
    onDragOver: (e: DragEvent) => { if ([ART, PIC].some(t => e.dataTransfer.types.includes(t))) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; setOver(e) } },
    onDragLeave: left,
    onDrop: (e: DragEvent) => {
      const { types } = e.dataTransfer, arts = starsIn(e.dataTransfer)
      setOver(false)
      if (!arts.length && !types.includes(PIC)) return
      e.preventDefault(); e.stopPropagation()
      if (!arts.length) return toast('This can’t go into the collection as it is. Put it in a gallery, and it gets a star there.')
      take(arts)
    },
  } }
}
/** Whether something of this block is being dragged. The folders then show that they take it. */
function useSorting() {
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!on) return
    // A tile that went away doesn't say that its drag ended. The pointer only moves again after it.
    const end = () => setOn(false), when = ['dragend', 'drop', 'pointermove'] as const
    document.body.classList.add('sorting')
    for (const t of when) addEventListener(t, end, true)
    return () => { document.body.classList.remove('sorting'); for (const t of when) removeEventListener(t, end, true) }
  }, [on])
  // Browsers give up a drag when the page changes right as it starts.
  return { on, start: () => void setTimeout(() => setOn(true)) }
}
function Name({ value, onDone }: { value: string; onDone: (name: string) => void }) {
  const done = useRef(false)
  const end = (name: string) => { if (!done.current) { done.current = true; onDone(name.trim()) } }
  return <input autoFocus defaultValue={value} maxLength={40} aria-label="Folder name" placeholder="Folder name" onFocus={e => e.target.select()} onBlur={e => end(e.target.value)}
    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) end(e.currentTarget.value); if (e.key === 'Escape') { e.stopPropagation(); end('') } }} />
}
function Tab({ to, album, folder, label, count, on, onOpen, onPut, onAuto, ready }: { onAuto?: () => void; onPut: (arts: Art[]) => void; /** Something that could go here is being dragged. */ ready: boolean; to: Place; /** A shared one. */ album?: Album; folder?: Folder; label: string; count: number; on: boolean; onOpen: () => void }) {
  const drop = useDrop(onPut), me = useSession(s => s.me!.id), sfw = folder?.sfw ?? album?.sfw, [naming, setNaming] = useState(false)
  if (folder && naming) return <Name value={folder.name} onDone={name => { setNaming(false); if (name && name !== folder.name) run(api('PATCH', `/folders/${folder.id}`, { name })) }} />
  return (
    <button className={`folder ${drop.over ? 'over' : ''} ${ready ? 'ready' : ''}`} aria-pressed={on} title={`${label}${sfw ? ', SFW only' : ''}${folder ? '. Double-click to rename' : ''}`} {...drop.on} onClick={onOpen} onDoubleClick={() => setNaming(!!folder)}
      onContextMenu={e => album ? album.ownerId === me && offer(e, [{ label: album.sfw ? 'Allow everything in it' : 'Only allow SFW in it', icon: album.sfw ? Shield : ShieldCheck, ...(album.sfw ? { run: () => setAlbumSfw(album.id, false) } : { more: [{ label: 'Turn on, and take out the rest for everyone', icon: ShieldCheck, run: () => setAlbumSfw(album.id, true) }] }) },
        { label: 'Delete shared folder', icon: Trash2, more: [{ label: album.members.length > 1 ? `Delete for all ${album.members.length} people` : 'Delete for good', icon: Trash2, danger: true, run: () => run(deleteAlbum(album.id)) }] }]) : folder && offer(e, [{ label: 'Rename folder', icon: Pencil, run: () => setNaming(true) },
        { label: 'Fill by itself…', icon: Wand, run: () => onAuto!() },
        { label: folder.sfw ? 'Allow everything in it' : 'Only allow SFW in it', icon: folder.sfw ? Shield : ShieldCheck, run: () => setSfw(folder, !folder.sfw) },
        { label: 'Delete folder', icon: Trash2, more: [{ label: 'Delete, and keep its artworks', icon: Trash2, danger: true, run: () => run(api('DELETE', `/folders/${folder.id}`)) }] }])}>
      {album && <FolderHeart size={15} />}{album?.sfw && <ShieldCheck size={15} aria-label="SFW only" />}{folder && (folder.sfw ? <ShieldCheck size={15} aria-label="SFW only" /> : on ? <FolderOpen size={15} /> : <Closed size={15} />)}<span>{label}</span>{folder?.auto && <Wand size={12} aria-label="Fills itself" />}<small>{count}</small>
    </button>
  )
}

export function View({ config, setConfig }: BlockProps) {
  const { saves, loaded, folders, places } = useLibrary()
  const scroller = useRef<HTMLDivElement>(null), [adding, setAdding] = useState<Art[] | null>(null)
  // The folder may have been deleted elsewhere.
  const [oneByOne, setOneByOne] = useState<string[] | null>(null)
  const albums = useAlbums(s => s.albums), arts = useAlbums(s => s.arts), me = useSession(s => s.me)!
  const [starting, setStarting] = useState(false), [share, setShare] = useState(false)
  const place: Place = albums[albumOf(config.folder)] ? config.folder : folders.some(f => f.id === config.folder) || (config.folder === 'none' && folders.length) ? config.folder : 'all'
  const folder = folders.find(f => f.id === place)
  const album = albums[albumOf(place)], inside = album && arts[album.id]
  useEffect(() => { if (album && !inside) void openArts(album.id) }, [album?.id])
  const all = useMemo(() => (inside ? inside.map(x => x.art) : album ? [] : place === 'all' ? saves : saves.filter(a => (places[a.key] ?? 'none') === place)), [saves, places, place, inside])
  const [q, setQ] = useState(''), [picks, setPicks] = useState<Pick[]>([]), [panel, setPanel] = useState<Panel>(null), searching = !!q.trim() || picks.length > 0
  const items = useMemo(() => sift(all, picks, q), [all, picks, q]), look = (p: Pick[], text: string) => { setPicks(p); setQ(text); setPanel(null); setStarting(false); if (scroller.current) scroller.current.scrollTop = 0 }
  // Someone else's explicit picture is blurred for people who haven't turned those on.
  const others = useMemo(() => new Set(inside?.filter(x => x.by !== me.id && x.art.explicit !== false).map(x => x.art.key)), [inside, me.id])
  const counts = useMemo(() => { const n = new Map<number, number>(); for (const id of Object.values(places)) n.set(id, (n.get(id) ?? 0) + 1); return n }, [places])
  // Choosing several, to sort them together.
  const [picked, setPicked] = useState<Set<string> | null>(null), last = useRef(''), sorting = useSorting()
  const chosen = useMemo(() => (picked ? items.filter(a => picked.has(a.key)) : []), [items, picked])
  /** Ready for the next ones. */
  const sorted = () => setPicked(p => p && new Set())
  const pick: Picking = {
    keys: picked,
    toggle(art, range) {
      const next = new Set(picked), from = range ? items.findIndex(a => a.key === last.current) : -1, to = items.indexOf(art)
      if (from >= 0) for (const a of items.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(a.key)
      else if (!next.delete(art.key)) next.add(art.key)
      last.current = art.key
      setPicked(next)
    },
    along: art => (picked?.has(art.key) ? chosen : [art]),
    menu: art => (picked?.has(art.key) && chosen.length > 1 ? [[folderItem(chosen, sorted), { label: 'Select none', icon: SquareX, run: sorted }]] : null),
  }
  const byArtist = (art: Art) => items.filter(a => a.source === art.source && a.artistKey === art.artistKey)
  const drop = useDrop(arts => put(arts, place), sorting.on), take = useDrop(arts => setAdding(arts))
  const keys = (e: KeyboardEvent) => {
    if (!picked || (e.target as Element).closest('input')) return
    if (e.key === 'Escape') setPicked(null); else if (e.key.toLowerCase() === 'a' && (e.ctrlKey || e.metaKey)) setPicked(new Set(items.map(a => a.key))); else return
    e.preventDefault(); e.stopPropagation()
  }
  const open = (folder: Place) => { setPicked(null); last.current = ''; setStarting(false); setShare(false); if (panel === 'twins' || panel === 'auto') setPanel(null); setConfig({ folder }); if (scroller.current) scroller.current.scrollTop = 0 }
  const tab = (to: Place, label: string, count: number, folder?: Folder, album?: Album) => <Tab key={to} to={to} folder={folder} album={album} label={label} count={count} on={place === to} onOpen={() => open(to)} onPut={arts => { put(arts, to); sorted() }} onAuto={() => { open(to); setPanel('auto') }} ready={sorting.on && place !== to && (to !== 'all' || !!album)} />
  return (
    <div className="collection" onDragStartCapture={sorting.start} onKeyDown={keys}>
      {loaded && (saves.length > 0 || album) && <Search items={all} q={q} picks={picks} onLook={look} panel={panel} onPanel={p => { setPicked(null); setStarting(false); setPanel(p) }} />}
      {loaded && <div className="folders" role="group" aria-label="Folders">
        {tab('all', 'All', saves.length)}
        {folders.map(f => tab(f.id, f.name, counts.get(f.id) ?? 0, f))}
        {folders.length > 0 && tab('none', 'Unsorted', saves.length - Object.keys(places).length)}
        {Object.values(albums).map(a => tab(`a${a.id}`, a.name, a.count, undefined, a))}
        {adding ? <Name value="" onDone={name => { setAdding(null); if (name) run(newFolder(name).then(f => { if (!adding.length) return open(f.id); sorted(); return putInFolder(adding, f.id) })) }} />
          : <button className={`folder ${take.over ? 'over' : ''} ${sorting.on ? 'ready' : ''}`} {...take.on} onClick={() => setAdding([])}><FolderPlus size={15} /><span>New folder</span></button>}
        <button className="folder" aria-expanded={starting} title="Collect together with others" onClick={() => { setPanel(null); setStarting(!starting) }}><UsersRound size={15} /><span>Share a folder</span></button>
        {items.length > 0 && !starting && !panel && <button className="folder" aria-pressed={!!picked} title="Select several, to sort them together" onClick={() => setPicked(picked ? null : new Set())}><SquareCheck size={15} /><span>Select</span></button>}
        {folder && !starting && <button className="folder" aria-pressed={panel === 'auto'} title="Give it tags or artists, and matching stars go in" onClick={() => { setPicked(null); setPanel(panel === 'auto' ? null : 'auto') }}><Wand size={15} /><span>Fill itself</span></button>}
        {place === 'none' && items.length > 0 && !starting && !panel && <button className="folder" title="Go through them full screen" onClick={() => { setPicked(null); setOneByOne(items.map(a => a.key)) }}><Images size={15} /><span>One at a time</span></button>}
      </div>}
      {starting ? <div className="scroll pad"><Start kit={kit} mine={albums} onPick={id => open(`a${id}`)} /></div>
        : panel === 'auto' && folder ? <Rules key={folder.id} folder={folder} saves={saves} onDone={() => setPanel(null)} />
        : panel === 'twins' ? <Twins onDone={() => setPanel(null)} />
        : panel === 'stats' ? <div className="scroll"><Stats items={items} own={!album} where={`${place === 'all' ? 'Your whole collection' : place === 'none' ? 'What’s in no folder' : `The folder “${album?.name ?? folders.find(f => f.id === place)?.name}”`}${searching ? ', as searched' : ''}`} onPick={p => look([...picks, p], '')} onFolder={place === 'all' ? id => { setPanel(null); open(id) } : undefined} /></div> : <>
      {album && <div className="joint shared-folder"><Head kit={kit} it={album} share={share} onShare={setShare} />{share && <Share kit={kit} it={album} />}</div>}
      <div className="shelf" {...drop.on}><div className="scroll feed" ref={scroller}>
        {items.length ? <ArtWall pick={pick} items={items} size={config.size} scroller={scroller} veil={album && !me.explicit ? a => others.has(a.key) : undefined}
          more={a => [album && { label: 'Take out of this folder', icon: FolderMinus, run: () => takeFromAlbum(album.id, a.key) },
            { label: 'Select', icon: SquareCheck, run: () => pick.toggle(a, false) }, !!a.artist && { label: `Search for ${a.artist}`, icon: SearchIcon, run: () => look([{ kind: 'artist', value: a.artist }], '') }, !!a.artistKey && byArtist(a).length > 1 && { label: `Select all ${byArtist(a).length} by ${a.artist}`, icon: UserRound, run: () => { setPicked(new Set([...(picked ?? []), ...byArtist(a).map(x => x.key)])) } }]} />
          : (album ? inside : loaded) && <div className="state">{searching && all.length ? <><p>Nothing fits that.</p>{place !== 'all' && !album ? <button className="btn" onClick={() => open('all')}>Search the whole collection</button> : <p className="dim">Every word has to be in the artist, tags or title. A minus in front leaves something out.</p>}</> : album ? <><p>This folder is empty.</p><p className="dim">Drag artworks onto it, or right-click one and pick “Put in a folder”. Everyone in it sees them at once.</p></> : !saves.length ? <><p>Your collection is empty.</p><p className="dim">Press the star on any artwork, or drag it here.</p></>
            : place === 'none' ? <p>Everything is in a folder.</p> : <><p>This folder is empty.</p><p className="dim">Drag artworks onto its name, or right-click one and pick “Put in a folder”.</p></>}</div>}
      </div>{drop.over && <div className="drop-here">{place === 'all' || place === 'none' ? 'Drop to save here' : 'Drop to put it in this folder'}</div>}</div>
      {picked && <div className="picking" role="toolbar" aria-label="Selected artworks">
        <span role="status">{chosen.length ? <><b>{chosen.length} selected.</b> <span className="by-mouse">Drag them onto a folder.</span></> : 'Click artworks. Shift-click selects a row of them.'}</span>
        <button className="btn" onClick={() => setPicked(new Set(chosen.length === items.length ? [] : items.map(a => a.key)))}>{chosen.length === items.length ? 'Select none' : 'Select all'}</button>
        <button className="btn primary" disabled={!chosen.length} onClick={e => openMenu(e.currentTarget, folderItem(chosen, sorted).more!)}><Closed size={15} />Put in a folder</button>
        <IconButton label="Done selecting" onClick={() => setPicked(null)}><X size={17} /></IconButton></div>}</>}
      {oneByOne && <Sort keys={oneByOne} onClose={() => setOneByOne(null)} />}
    </div>
  )
}
export const Settings = ({ config, setConfig }: BlockProps) => { const albums = useAlbums(s => s.albums), me = useSession(s => s.me!.id), id = albumOf(config.folder ?? 'all'), folder = useLibrary(s => s.folders.find(f => f.id === config.folder)); return <>
  <div className="field"><span className="label">Image size</span><Segmented label="Image size" value={config.size} options={sizes} onChange={size => setConfig({ size })} /></div>
  {folder && <Toggle label={`Only SFW in “${folder.name}”`} hint="Questionable, explicit and R-18 artworks can’t be put in this folder. Those in it now go to Unsorted." on={!!folder.sfw} onChange={on => void setSfw(folder, on)} />}
  {albums[id] && (albums[id].ownerId === me ? <Toggle label={`Only SFW in “${albums[id].name}”`} hint="Questionable, explicit and R-18 artworks can’t be put in this folder. Those in it now are taken out for everyone." on={!!albums[id].sfw} onChange={on => void setAlbumSfw(id, on)} />
    : albums[id].sfw && <div className="field"><small>“{albums[id].name}” only takes SFW artworks. Its owner can change that.</small></div>)}
  {albums[id] && <Manage kit={kit} mine={albums} id={id} onPick={id => setConfig({ folder: `a${id}` })} />}
</> }
