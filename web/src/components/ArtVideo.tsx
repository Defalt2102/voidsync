/** The player for a video from Danbooru or Gelbooru. While it can't play, its picture stays, with the reason. */
import { useEffect, useRef, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import type { Art } from '../../../shared/types.ts'
import { useCompanion } from '../lib/companion.ts'
import { waysTo } from '../lib/clips.ts'
import { openWindow } from '../lib/inside.ts'
import { useRemoteImage } from '../lib/remoteImage.ts'
import './art-video.css'

/** Kept while the page is open, so the next one is as loud. */
let volume = 0.7, muted = false
export function ArtVideo({ art }: { art: Art }) {
  const url = art.video!, companion = useCompanion(s => s.version), poster = useRemoteImage(art.thumb, true)
  const [n, setN] = useState(0), [src, setSrc] = useState<string | null>(null), [failed, setFailed] = useState(false), video = useRef<HTMLVideoElement>(null)
  useEffect(() => { setN(0); setFailed(false) }, [url, companion])
  useEffect(() => {
    const stop = new AbortController(), way = waysTo(url)[n]
    let made: string | null = null
    setSrc(null)
    if (!way) return setFailed(true)
    way(stop.signal).catch(() => null).then(s => { if (stop.signal.aborted) { if (s?.startsWith('blob:')) URL.revokeObjectURL(s); return } if (s) setSrc(made = s); else setN(n + 1) })
    return () => { stop.abort(); if (made?.startsWith('blob:')) URL.revokeObjectURL(made) }
  }, [url, companion, n])
  useEffect(() => { const v = video.current; if (v && src) { v.volume = volume; v.muted = muted } }, [src])
  if (src) return <video ref={video} key={src} src={src} poster={poster.src} controls autoPlay loop playsInline aria-label={art.title} style={art.w && art.h ? { aspectRatio: `${art.w}/${art.h}` } : undefined}
    onVolumeChange={e => { volume = e.currentTarget.volume; muted = e.currentTarget.muted }} onError={() => setN(n + 1)} />
  return (
    <div className="art-video"><img src={poster.src} alt={art.title} referrerPolicy="no-referrer" onError={poster.onError} />
      {failed ? <div className="says" role="status"><p>{companion ? 'This video didn’t load here.' : 'Videos need the VoidSync companion.'}</p><button type="button" className="btn" onClick={() => openWindow(art.url)}><ExternalLink size={16} />Watch in a small window</button></div>
        : <span className="says" role="status">Loading the video…</span>}
    </div>
  )
}
