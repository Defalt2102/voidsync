/** A watchroom for “Only you”: a plain player with a list of its own. On a shared board everyone has their own, see `film` and `films` in shared/own.ts. */
import { useEffect, useRef, useState } from 'react'
import { ListPlus, Play, SkipForward, UsersRound, X } from 'lucide-react'
import { ours } from '../../lib/pull.ts'
import { useOver } from '../../lib/over.ts'
import { IconButton } from '../../components/ui.tsx'
import { framePlayer, frameSrc, siteOf } from '../../lib/players.ts'
import { parseVideo, type Playable } from '../../lib/video.ts'
import { titled, useWatched } from '../../state/activity.ts'
import type { BlockProps } from '../registry.ts'
import './solo.css'

/** Players that say what they play are listened to. Nothing else is asked of them. */
const talks = (v: Playable) => { const site = siteOf(v); return site === 'youtube' || site === 'vimeo' ? site : null }
function Frame({ v, url, auto }: { v: Playable; url: string; auto: boolean }) {
  const el = useRef<HTMLIFrameElement>(null), site = talks(v)
  useEffect(() => {
    if (!site) return
    const p = framePlayer(el.current!, site)
    p.onChange = () => titled(url, p.read()?.title)
    return p.destroy
  }, [])
  return <iframe ref={el} src={site ? frameSrc(v, auto, 0) : v.src} title={v.label} allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write" allowFullScreen />
}

type Part = Pick<BlockProps, 'config' | 'setConfig'>
/** Under `url` and `queue` lies what the video players of before 1.85 had. */
const listOf = (c: BlockProps['config']): { url: string; queue: string[] } => ({ url: c.film ?? c.url ?? '', queue: c.films ?? c.queue ?? [] })
export function Solo({ config, setConfig }: Part) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const { url, queue } = listOf(config)
  // A file stays on this computer. It's gone after a reload.
  const [file, setFile] = useState<{ src: string; name: string } | null>(null), { over, set: setOver, left } = useOver()
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.src) }, [file])
  const now = url ? parseVideo(url, !!config.play) : null
  useWatched(url || undefined, now?.label ?? 'Video', !!config.play)
  const next = () => { setFile(null); setConfig({ film: queue[0] ?? '', films: queue.slice(1), play: true }) }
  const take = (later: boolean) => {
    if (!text.trim()) return
    if (!parseVideo(text)) return setError('That link can’t be played here. Try YouTube, Twitch, Kick, Vimeo, Niconico, Bilibili or a direct .mp4 link.')
    setText('')
    if (later && now) setConfig({ films: [...queue, text.trim()].slice(-50) })
    else { setFile(null); setConfig({ film: text.trim(), play: true }) }
  }
  return (
    <div className={`player ${over ? 'over' : ''}`} onDragOver={e => { if (e.dataTransfer.types.includes('Files') && !ours(e.dataTransfer.types)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(e) } }} onDragLeave={left}
      onDrop={e => { setOver(false); const f = [...e.dataTransfer.files].find(f => !f.type.startsWith('image/')); if (f) { e.preventDefault(); setFile({ src: URL.createObjectURL(f), name: f.name }) } }}>
      <div className="screen">
        {file ? <video key={file.src} src={file.src} title={file.name} controls autoPlay playsInline onEnded={() => (queue.length ? next() : undefined)} onError={() => { setFile(null); setError('This browser can’t play that file. MP4 and WebM work best.') }} />
          : !now ? <div className="state"><p>Paste a link below, or drop a file here.</p><p className="dim">YouTube, Twitch, Kick, Vimeo, Niconico, Bilibili and video files. What you click in a Twitch and YouTube block plays here too.</p></div>
          : now.kind === 'file' ? <video key={now.src} src={now.src} controls autoPlay={!!config.play} playsInline onEnded={() => queue.length && next()} />
          : <Frame key={now.src} v={now} url={url} auto={!!config.play} />}
      </div>
      <form onSubmit={e => { e.preventDefault(); take(false) }}>
        <input value={text} onChange={e => { setText(e.target.value); setError('') }} placeholder="Paste a video link" aria-label="Video link" autoComplete="off" />
        <IconButton label="Play now" onClick={() => take(false)}><Play size={16} /></IconButton>
        <IconButton label="Play later" onClick={() => take(true)}><ListPlus size={17} /></IconButton>
        {queue.length > 0 && <IconButton label="Skip to next" onClick={next}><SkipForward size={16} /></IconButton>}
        <IconButton label="Watch with friends" onClick={() => setConfig({ solo: false })}><UsersRound size={16} /></IconButton>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {queue.length > 0 && (
        <ol>{queue.map((q, i) => (
          <li key={q + i}><button onClick={() => { setFile(null); setConfig({ film: q, films: queue.filter((_, j) => j !== i), play: true }) }}>{parseVideo(q)?.label ?? 'Video'}<small>{q.replace(/^https?:\/\/(www\.)?/, '')}</small></button>
            <IconButton label="Remove from queue" onClick={() => setConfig({ films: queue.filter((_, j) => j !== i) })}><X size={14} /></IconButton></li>
        ))}</ol>
      )}
    </div>
  )
}
export const SoloSettings = ({ config, setConfig }: Part) => {
  const { url, queue } = listOf(config)
  return <div className="field"><span className="label">Playback</span>
    <button className="btn" disabled={!url && !queue.length} onClick={() => setConfig({ film: '', films: [] })}>Clear video and list</button></div>
}
