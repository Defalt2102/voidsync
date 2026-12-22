import { useEffect, useState } from 'react'
import type { Art } from '../../../shared/types.ts'
import { AdultToggle } from '../components/AdultToggle.tsx'
import { useCompanion } from '../lib/companion.ts'
import { look, useDetailed } from '../lib/details.ts'
import { onServer } from '../lib/feeds.ts'
import { newer } from '../lib/notes.ts'
import { imageUrl, smaller } from '../lib/remoteImage.ts'
import type { Feed } from '../lib/useFeed.ts'
import { useUI } from '../state/ui.ts'
import { ArtWall } from './ArtWall.tsx'
import { BooruSettings, BooruWall } from './Booru.tsx'
import type { BlockProps } from './registry.ts'

/** Older companions don't read Gelbooru. */
const NEEDS = '1.8.0'
/** Older ones can't ask Gelbooru for all of its content. */
const ALL_NEEDS = '1.9.0'

/** Gelbooru doesn't say how big pictures are, so their thumbnails are measured before they get a place on the wall. */
const shapes = new Map<string, { w: number; h: number }>(), measuring = new Set<string>()
function measure({ key, thumb }: Art) {
  return new Promise<void>(done => {
    const img = new Image(), set = (w: number, h: number) => { if (!shapes.has(key)) shapes.set(key, { w, h }); measuring.delete(key); done() }
    measuring.add(key)
    if (shapes.size > 4000) shapes.clear()
    img.referrerPolicy = 'no-referrer'
    img.onload = () => set(img.naturalWidth || 3, img.naturalHeight || 4)
    img.onerror = () => set(3, 4)
    setTimeout(set, 4000, 3, 4)
    img.src = imageUrl(smaller(thumb) ?? thumb)
  })
}
function Wall({ feed, size }: { feed: Feed<Art>; size: 's' | 'm' | 'l' }) {
  const [, again] = useState(0), items = useDetailed(feed.items)
  useEffect(() => {
    let here = true, soon = 0
    for (const a of feed.items) if (!a.w && !shapes.has(a.key) && !measuring.has(a.key)) void measure(a).then(() => { if (here && !soon) soon = window.setTimeout(() => { soon = 0; again(n => n + 1) }, 60) })
    return () => { here = false; clearTimeout(soon) }
  }, [feed.items])
  // In order, up to the first one that isn't measured yet.
  const ready: Art[] = []
  for (const a of items) { const s = shapes.get(a.key) ?? (a.w ? a : null); if (!s) break; ready.push({ ...a, w: s.w, h: s.h }) }
  return <ArtWall items={ready} size={size} scroller={feed.scroller} onLook={look} onEnd={ready.length === items.length ? feed.more : undefined} />
}

export function View({ config, setConfig }: BlockProps) {
  const version = useCompanion(s => s.version)
  if (version && newer(NEEDS, version) && !onServer()) return (
    <div className="state"><p>Gelbooru takes the newest VoidSync companion.</p><p className="dim">It only shows its pictures with it.</p><button className="btn primary" onClick={() => useUI.setState({ guide: true })}>Update it</button></div>)
  return <BooruWall site="gelbooru" config={config} setConfig={setConfig}>{feed => <Wall feed={feed} size={config.size} />}</BooruWall>
}
export function Settings({ config, setConfig }: BlockProps) {
  const version = useCompanion(s => s.version), old = config.all && version && newer(ALL_NEEDS, version) && !onServer()
  return (
    <BooruSettings site="gelbooru" config={config} setConfig={setConfig} now="Today" hint="Put a space between tags to find posts with all of them. No account needed.">
      <AdultToggle label="Display all content" hint="Also what Gelbooru leaves out by default, such as gore. The ratings above still count, and sexualised minors stay blocked." yes="Yes, display everything" on={!!config.all} onChange={all => setConfig({ all })} />
      {old && <div className="field" role="status"><small>This takes the newest VoidSync companion. Until then, you see what Gelbooru shows by default.</small><button type="button" className="btn" onClick={() => useUI.setState({ guide: true })}>Update it</button></div>}
    </BooruSettings>
  )
}
