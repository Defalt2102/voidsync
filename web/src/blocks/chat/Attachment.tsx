import { useState } from 'react'
import type { Attachment as Shared } from '../../../../shared/types.ts'
import { useRemoteImage } from '../../lib/remoteImage.ts'
import { FavoriteGif } from './GifPicker.tsx'

/** Shared media keeps its place while loading, so the chat never jumps. */
export function Attachment({ a }: { a: Shared }) {
  const { src, failed, onError } = useRemoteImage(a.src)
  const [gone, setGone] = useState(false)
  const width = Math.max(90, Math.min(300, a.w, (320 * a.w) / a.h))
  if (failed || gone) return <p className="dim">This {a.kind === 'video' ? 'video' : 'image'} isn’t available anymore.</p>
  const img = <img src={src} alt={a.title || 'Shared image'} draggable={false} referrerPolicy="no-referrer" onError={onError} />
  return (
    <div className="shared" style={{ width, aspectRatio: `${a.w}/${a.h}` }}>
      {a.kind === 'video' ? <video src={a.src} controls preload="metadata" playsInline onError={() => setGone(true)} />
        : a.kind === 'gif' ? <>{img}<FavoriteGif gif={a} /></>
        : <a href={a.kind === 'art' ? a.link : a.src} target="_blank" rel="noreferrer" draggable={false} title={a.kind === 'art' ? a.title : undefined}>{img}</a>}
    </div>
  )
}
