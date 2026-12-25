/** One picture at random, from tags or from what you saved. A new one on request, or by itself after a while. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Dices, Pause, Play } from 'lucide-react'
import type { Art } from '../../../shared/types.ts'
import { AdultToggle } from '../components/AdultToggle.tsx'
import { SaveButton } from '../components/SaveButton.tsx'
import { IconButton, ListInput, Segmented, Toggle } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { NEEDS_COMPANION, loadFeed, useEpoch } from '../lib/feeds.ts'
import { FolderSelect, usePool } from '../lib/pool.tsx'
import { dragArt } from '../lib/drag.ts'
import { artItems, offer, openOne } from '../lib/menu.ts'
import { useRemoteImage, useWalled } from '../lib/remoteImage.ts'
import { suggest } from '../lib/tags.ts'
import { address } from '../lib/useFeed.ts'
import { NeedsCompanion } from './FeedShell.tsx'
import { artistGoesOn } from '../state/wires.ts'
import type { BlockProps } from './registry.ts'
import './pick.css'

const UNITS = { s: 1, m: 60, h: 3600 }
type Unit = keyof typeof UNITS
const everyOf = (c: Record<string, any>) => (c.timer ? Math.max(5, (Number(c.every) || 5) * UNITS[(c.unit ?? 'm') as Unit]) : 0)

export function View({ block, config, setConfig }: BlockProps) {
  const saved = config.from === 'saved', pool = usePool(config.folder, saved), epoch = useEpoch(e => e.n), walled = useWalled(s => s['cdn.donmai.us'])
  const [art, setArt] = useState<Art | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [turn, setTurn] = useState(0)
  const waiting = useRef<Art[]>([]), run = useRef(0), now = useRef<Art | null>(null)
  now.current = art
  const wish = JSON.stringify(saved ? ['saved', config.folder] : [config.tags, config.hide, config.sensitive, config.explicit])
  const draw = useCallback(async (asked = false) => {
    const mine = ++run.current, show = (a?: Art) => { if (mine !== run.current) return; if (a) artistGoesOn(block.id, a, asked); setBusy(false); setError(''); setArt(a ?? null); setTurn(t => t + 1) }
    if (saved) {
      if (!pool) return
      const others = pool.filter(a => a.key !== now.current?.key), from = others.length ? others : pool
      return show(from[Math.floor(Math.random() * from.length)])
    }
    if (waiting.current.length) return show(waiting.current.pop())
    setBusy(true)
    try {
      const page = await loadFeed<Art>(address('danbooru', { q: config.tags, hide: config.hide, sensitive: config.sensitive, explicit: config.explicit, random: Math.random().toString(36).slice(2, 12) }))
      if (mine !== run.current) return
      waiting.current = page.items.filter(a => a.key !== now.current?.key)
      show(waiting.current.pop())
    } catch (e) { if (mine === run.current) { setBusy(false); setError(errorText(e)); setTurn(t => t + 1) } }
  }, [wish, pool, block.id])
  const latest = useRef(draw)
  latest.current = draw
  // Something else to draw from. A picture saved in the meantime is no reason for a new one.
  useEffect(() => { waiting.current = []; void latest.current() }, [wish, epoch])
  useEffect(() => { if (saved && pool && (!now.current || !pool.some(a => a.key === now.current!.key))) void latest.current() }, [pool])

  const every = everyOf(config), [left, setLeft] = useState(0)
  useEffect(() => {
    if (!every || config.paused) return
    // Only counts while it's seen.
    let past = 0, last = Date.now()
    setLeft(every)
    const t = setInterval(() => {
      const n = Date.now()
      if (!document.hidden) past += Math.min(n - last, 2000)
      last = n
      if (past >= every * 1000) { past = 0; void latest.current() }
      setLeft(Math.ceil(every - past / 1000))
    }, 500)
    return () => clearInterval(t)
  }, [every, config.paused, turn])

  if (walled && !saved) return <NeedsCompanion>Danbooru stopped showing its pictures inside other websites. With the VoidSync companion, they work.</NeedsCompanion>
  if (error === NEEDS_COMPANION) return <NeedsCompanion>Drawing from Danbooru takes the VoidSync companion.</NeedsCompanion>
  return (
    <div className="random" onContextMenu={e => offer(e, [{ label: 'New picture', icon: Dices, run: () => draw(true) }], ...(art ? artItems(art, openOne(art)) : []))}>
      {art ? <Picture key={art.key} art={art} /> : <div className="state">{error ? <p className="error">{error}</p> : !busy && (!saved || pool) && <p className="dim">{saved ? 'Nothing is saved here yet. Save artworks, or draw from tags in the block settings.' : 'Nothing matches these tags. Change them in the block settings.'}</p>}</div>}
      <div className="random-bar">
        <button type="button" className="btn primary" disabled={busy} onClick={() => void draw(true)}><Dices size={16} />New picture</button>
        {every > 0 && <><IconButton label={config.paused ? 'Go on by itself' : 'Stay on this one'} onClick={() => setConfig({ paused: !config.paused })}>{config.paused ? <Play size={15} /> : <Pause size={15} />}</IconButton><small>{config.paused ? 'Paused' : left > 90 ? `${Math.round(left / 60)} min` : `${left} s`}</small></>}
        {art && <span className="about"><b>{art.title}</b><small>{art.artist}</small></span>}
      </div>
    </div>
  )
}
function Picture({ art }: { art: Art }) {
  const { src, failed, onError } = useRemoteImage(art.full), [ready, setReady] = useState(false)
  return (
    <div className={`random-pic ${ready ? 'in' : ''}`} data-explicit={art.explicit || undefined} draggable onDragStart={e => dragArt(e, art)}>
      <button type="button" aria-label={`${art.title} by ${art.artist}`} onClick={openOne(art)}>{failed ? <span className="dim">The picture didn’t load</span> : <img src={src} alt="" draggable={false} referrerPolicy="no-referrer" onError={onError} onLoad={() => setReady(true)} />}</button>
      {art.video && <span className="clip-mark"><Play size={13} /></span>}
      <SaveButton art={art} />
    </div>
  )
}
const clean = (raw: string) => { const parts = raw.trim().toLowerCase().split(/\s+/); return parts.length > 12 ? { error: 'Up to 12 tags per entry.' } : parts.join(' ') }
const pretty = (t: string) => t.replace(/ /g, ' + ').replace(/_/g, ' ')
export function Settings({ block, config, setConfig }: BlockProps) {
  const saved = config.from === 'saved'
  return <>
    <div className="field"><span className="label">Draw from</span><Segmented label={`Draw from ${block.id}`} value={saved ? 'saved' : 'tags'} onChange={from => setConfig({ from })} options={[['tags', 'Danbooru tags'], ['saved', 'My collection']]} /></div>
    {saved ? <label className="field"><span className="label">Folder</span><FolderSelect value={config.folder} onChange={folder => setConfig({ folder })} /></label>
      : <><ListInput label="Tags" items={config.tags} display={pretty} placeholder="hatsune_miku" hint="Each draw uses one of these. Put a space between tags to combine them." suggest={suggest.danbooru.search} clean={clean} onChange={tags => setConfig({ tags })} />
        <ListInput label="Never with" items={config.hide} display={pretty} placeholder="spider" suggest={suggest.danbooru.tags} clean={r => r.trim().toLowerCase().replace(/\s+/g, '_')} onChange={hide => setConfig({ hide })} />
        <Toggle label="Include sensitive posts" hint="Swimwear and similar." on={!!config.sensitive} onChange={sensitive => setConfig({ sensitive })} />
        <AdultToggle label="Include explicit posts" hint="Questionable and explicit ratings. Adults only." yes="Yes, show explicit posts" on={!!config.explicit} onChange={explicit => setConfig({ explicit })} /></>}
    <Toggle label="New picture by itself" on={!!config.timer} onChange={timer => setConfig({ timer, paused: false })} />
    {config.timer && <div className="field"><span className="label">Every</span><div className="row">
      <input type="number" min={1} max={999} aria-label="How long" defaultValue={config.every ?? 5} onChange={e => { const every = Math.round(+e.target.value); if (every >= 1 && every <= 999) setConfig({ every }) }} style={{ width: 90 }} />
      <Segmented<Unit> label={`Unit ${block.id}`} value={config.unit ?? 'm'} onChange={unit => setConfig({ unit })} options={[['s', 'Seconds'], ['m', 'Minutes'], ['h', 'Hours']]} /></div>
      <small>The shortest time is 5 seconds. It only counts while you’re looking.</small></div>}
  </>
}
