import { useState } from 'react'
import { ListPlus, Play, SkipForward, X } from 'lucide-react'
import { IconButton } from '../components/ui.tsx'
import { parseVideo } from '../lib/video.ts'
import { useWatched } from '../state/activity.ts'
import type { BlockProps } from './registry.ts'
import './video.css'

export function View({ config, setConfig }: BlockProps) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const queue: string[] = config.queue ?? []
  const now = config.url ? parseVideo(config.url, !!config.play) : null
  useWatched(config.url || undefined, now?.label ?? 'Video', !!config.play)
  const next = () => setConfig({ url: queue[0] ?? '', queue: queue.slice(1), play: true })
  const take = (later: boolean) => {
    if (!text.trim()) return
    if (!parseVideo(text)) return setError('That link can’t be played here. Try YouTube, Twitch, Kick, Vimeo, Niconico, Bilibili or a direct .mp4 link.')
    setText('')
    if (later && now) setConfig({ queue: [...queue, text.trim()].slice(-50) })
    else setConfig({ url: text.trim(), play: true })
  }
  return (
    <div className="player">
      <div className="screen">
        {!now ? <div className="state"><p>Paste a link below to watch it here.</p><p className="dim">YouTube, Twitch, Kick, Vimeo, Niconico, Bilibili and video files. What you click in a streams block plays here too.</p></div>
          : now.kind === 'file' ? <video key={now.src} src={now.src} controls autoPlay={!!config.play} playsInline onEnded={() => queue.length && next()} />
          : <iframe key={now.src} src={now.src} title={now.label} allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write" allowFullScreen />}
      </div>
      <form onSubmit={e => { e.preventDefault(); take(false) }}>
        <input value={text} onChange={e => { setText(e.target.value); setError('') }} placeholder="Paste a video link" aria-label="Video link" autoComplete="off" />
        <IconButton label="Play now" onClick={() => take(false)}><Play size={16} /></IconButton>
        <IconButton label="Play later" onClick={() => take(true)}><ListPlus size={17} /></IconButton>
        {queue.length > 0 && <IconButton label="Skip to next" onClick={next}><SkipForward size={16} /></IconButton>}
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {queue.length > 0 && (
        <ol>{queue.map((q, i) => (
          <li key={q + i}><button onClick={() => setConfig({ url: q, queue: queue.filter((_, j) => j !== i), play: true })}>{parseVideo(q)?.label ?? 'Video'}<small>{q.replace(/^https?:\/\/(www\.)?/, '')}</small></button>
            <IconButton label="Remove from queue" onClick={() => setConfig({ queue: queue.filter((_, j) => j !== i) })}><X size={14} /></IconButton></li>
        ))}</ol>
      )}
    </div>
  )
}
export const Settings = ({ config, setConfig }: BlockProps) => (
  <div className="field"><span className="label">Playback</span>
    <button className="btn" disabled={!config.url && !config.queue?.length} onClick={() => setConfig({ url: '', queue: [] })}>Clear video and queue</button></div>
)
