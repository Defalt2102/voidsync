import { useState } from 'react'
import type { Attachment as Shared } from '../../../../shared/types.ts'
import { useRemoteImage } from '../../lib/remoteImage.ts'
import { show } from '../../lib/inside.ts'
import { FavoriteGif } from './GifPicker.tsx'

/** Shared media keeps its place while loading, so the chat never jumps. */
export function Attachment({ a }: { a: Shared }) {
  const { src, failed, onError } = useRemoteImage(a.src)
  const [gone, setGone] = useState(false)
  const width = Math.max(90, Math.min(300, a.w, (320 * a.w) / a.h))
  if (failed && a.kind === 'art') return <p><a href={a.link} target="_blank" rel="noreferrer">{a.title || 'Open the artwork'}</a></p>
  if (failed || gone) return <p className="dim">This {a.kind === 'video' ? 'video' : 'image'} isn’t available anymore.</p>
  const img = <img src={src} alt={a.title || 'Shared image'} draggable={false} referrerPolicy="no-referrer" onError={onError} />
  return (
    <div className="shared" style={{ width, aspectRatio: `${a.w}/${a.h}` }}>
      {a.kind === 'video' ? <video src={a.src} controls preload="metadata" playsInline onError={() => setGone(true)} />
        : a.kind === 'gif' ? <>{img}<FavoriteGif gif={a} /></>
        : <button type="button" aria-label={a.title || 'View picture'} title={a.title} onClick={() => show({ kind: 'image', src: a.src, title: a.title, url: a.kind === 'art' ? a.link : `${location.origin}${a.src}` })}>{img}</button>}
    </div>
  )
}
