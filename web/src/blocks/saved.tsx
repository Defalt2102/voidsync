/** The collection: saved artworks, sorted into folders. */
import { useMemo, useRef, useState, type DragEvent } from 'react'
import { Folder as Closed, FolderOpen, FolderPlus, Pencil, Trash2 } from 'lucide-react'
import type { Art, Folder } from '../../../shared/types.ts'
import { Segmented } from '../components/ui.tsx'
import { api, errorText } from '../lib/api.ts'
import { ART } from '../lib/drag.ts'
import { offer } from '../lib/menu.ts'
import { newFolder, putInFolder, useLibrary } from '../state/library.ts'
import { toast } from '../state/ui.ts'
import { ArtWall, sizes } from './ArtWall.tsx'
import type { BlockProps } from './registry.ts'
import './feed.css'
import './saved.css'

/** What a block shows: a folder's id, everything, or what's in no folder. */
type Place = number | 'all' | 'none'
const run = (p: Promise<unknown>) => void p.catch(e => toast(errorText(e)))

/** Takes artworks dropped on it, from this block or any other. */
function useDrop(to: Place) {
  const [over, setOver] = useState(false)
  return { over, on: {
    onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes(ART)) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; setOver(true) } },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) },
    onDrop: (e: DragEvent) => {
      const art = e.dataTransfer.getData(ART)
      setOver(false)
      if (!art) return
      e.preventDefault(); e.stopPropagation()
      const a = JSON.parse(art) as Art, { places } = useLibrary.getState()
      // Everything is in "All" already, so dropping there only saves.
      void putInFolder(a, to === 'all' ? places[a.key] ?? null : to === 'none' ? null : to)
    },
  } }
}
function Name({ value, onDone }: { value: string; onDone: (name: string) => void }) {
  const done = useRef(false)
  const end = (name: string) => { if (!done.current) { done.current = true; onDone(name.trim()) } }
  return <input autoFocus defaultValue={value} maxLength={40} aria-label="Folder name" placeholder="Folder name" onFocus={e => e.target.select()} onBlur={e => end(e.target.value)}
    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) end(e.currentTarget.value); if (e.key === 'Escape') { e.stopPropagation(); end('') } }} />
}
function Tab({ to, folder, label, count, on, onOpen }: { to: Place; folder?: Folder; label: string; count: number; on: boolean; onOpen: () => void }) {
  const drop = useDrop(to), [naming, setNaming] = useState(false)
  if (folder && naming) return <Name value={folder.name} onDone={name => { setNaming(false); if (name && name !== folder.name) run(api('PATCH', `/folders/${folder.id}`, { name })) }} />
  return (
    <button className={`folder ${drop.over ? 'over' : ''}`} aria-pressed={on} title={folder ? `${label}. Double-click to rename` : label} {...drop.on} onClick={onOpen} onDoubleClick={() => setNaming(!!folder)}
      onContextMenu={e => folder && offer(e, [{ label: 'Rename folder', icon: Pencil, run: () => setNaming(true) },
        { label: 'Delete folder', icon: Trash2, more: [{ label: 'Delete, and keep its artworks', icon: Trash2, danger: true, run: () => run(api('DELETE', `/folders/${folder.id}`)) }] }])}>
      {folder && (on ? <FolderOpen size={15} /> : <Closed size={15} />)}<span>{label}</span><small>{count}</small>
    </button>
  )
}

export function View({ config, setConfig }: BlockProps) {
  const { saves, loaded, folders, places } = useLibrary()
  const scroller = useRef<HTMLDivElement>(null), [adding, setAdding] = useState(false)
  // The folder may have been deleted elsewhere.
  const place: Place = folders.some(f => f.id === config.folder) || (config.folder === 'none' && folders.length) ? config.folder : 'all'
  const items = useMemo(() => (place === 'all' ? saves : saves.filter(a => (places[a.key] ?? 'none') === place)), [saves, places, place])
  const counts = useMemo(() => { const n = new Map<number, number>(); for (const id of Object.values(places)) n.set(id, (n.get(id) ?? 0) + 1); return n }, [places])
  const drop = useDrop(place)
  const open = (folder: Place) => { setConfig({ folder }); if (scroller.current) scroller.current.scrollTop = 0 }
  const tab = (to: Place, label: string, count: number, folder?: Folder) => <Tab key={to} to={to} folder={folder} label={label} count={count} on={place === to} onOpen={() => open(to)} />
  return (
    <div className="collection" {...drop.on}>
      {loaded && <div className="folders" role="group" aria-label="Folders">
        {tab('all', 'All', saves.length)}
        {folders.map(f => tab(f.id, f.name, counts.get(f.id) ?? 0, f))}
        {folders.length > 0 && tab('none', 'Unsorted', saves.length - Object.keys(places).length)}
        {adding ? <Name value="" onDone={name => { setAdding(false); if (name) run(newFolder(name).then(f => open(f.id))) }} />
          : <button className="folder" onClick={() => setAdding(true)}><FolderPlus size={15} /><span>New folder</span></button>}
      </div>}
      <div className="scroll feed" ref={scroller}>
        {items.length ? <ArtWall items={items} size={config.size} scroller={scroller} />
          : loaded && <div className="state">{!saves.length ? <><p>Your collection is empty.</p><p className="dim">Press the star on any artwork, or drag it here.</p></>
            : place === 'none' ? <p>Everything is in a folder.</p> : <><p>This folder is empty.</p><p className="dim">Drag artworks onto its name, or right-click one and pick “Put in a folder”.</p></>}</div>}
      </div>
      {drop.over && <div className="drop-here">Drop to save here</div>}
    </div>
  )
}
export const Settings = ({ config, setConfig }: BlockProps) => (
  <div className="field"><span className="label">Image size</span><Segmented label="Image size" value={config.size} options={sizes} onChange={size => setConfig({ size })} /></div>
)
