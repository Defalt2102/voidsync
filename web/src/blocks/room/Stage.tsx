/** The picture with its bar, and everything that lies on it. */
import { useEffect, useRef, useState, type DragEvent, type RefObject } from 'react'
import { ListPlus, Play } from 'lucide-react'
import type { Room, RoomState } from '../../../../shared/types.ts'
import { siteOf } from '../../lib/players.ts'
import { useSession } from '../../state/session.ts'
import { called } from '../../state/social.ts'
import { Controls, toggle } from './Controls.tsx'
import { Glow } from './Glow.tsx'
import { ours } from '../../lib/pull.ts'
import { clock, type Show } from './links.ts'
import { Playing, type Remote } from './Playing.tsx'
import { usePrefs } from './prefs.ts'
import { Passing } from './Talk.tsx'

/** What someone else just did, in words. */
function change(a: RoomState, b: RoomState) {
  if (a.video?.id !== b.video?.id) return b.video ? 'put something on' : 'took it off'
  if (a.playing !== b.playing) return b.playing ? 'pressed play' : `paused at ${clock(b.pos)}`
  return a.rate !== b.rate ? `set the speed to ${b.rate}×` : `jumped to ${clock(b.pos)}`
}

export function Stage({ room, show, remote, full, onFull, chat, onChat, onAdd, onFiles, onNext, onAsk, onTitle }: {
  room: Room; show: Show | null; remote: RefObject<Remote | null>; full: boolean; onFull: () => void; chat: boolean; onChat: () => void
  onAdd: (url: string) => void; onFiles: (files: File[]) => void; onNext?: () => void; /** Wants a link. */ onAsk: () => void; onTitle: (t: string) => void
}) {
  const { state } = room, me = useSession(s => s.me!.id), own = usePrefs(s => s.own), [dragging, setDragging] = useState(false)
  const site = show?.kind === 'frame' ? siteOf(show) : null, steered = !!show && (show.kind === 'file' || !!site)

  // Frames swallow what's dragged over them, so something lies on top while a link is in the air.
  useEffect(() => {
    // A picture out of a page is both a link and a file, and nothing to watch.
    const on = (e: globalThis.DragEvent) => { const d = e.dataTransfer; if (d && !ours(d.types) && d.types.includes('text/uri-list') !== d.types.includes('Files') && ![...d.items].some(i => i.type.startsWith('image/'))) setDragging(true) }
    const off = (e: globalThis.DragEvent) => { if (e.type !== 'dragleave' || !e.relatedTarget) setDragging(false) }
    addEventListener('dragenter', on); for (const t of ['dragend', 'drop', 'dragleave'] as const) addEventListener(t, off)
    return () => { removeEventListener('dragenter', on); for (const t of ['dragend', 'drop', 'dragleave'] as const) removeEventListener(t, off) }
  }, [])
  const drop = (e: DragEvent) => { if (e.dataTransfer.files.length) { e.preventDefault(); return onFiles([...e.dataTransfer.files]) } const url = e.dataTransfer.getData('text/uri-list').split('\n').find(l => l && !l.startsWith('#')); if (url) { e.preventDefault(); onAdd(url) } }

  const [said, setSaid] = useState<{ rev: number; text: string } | null>(null), before = useRef(state)
  useEffect(() => {
    const old = before.current
    before.current = state
    const who = state.by !== me && state.rev > old.rev && room.members.find(m => m.id === state.by)
    if (who) setSaid({ rev: state.rev, text: `${called(who)} ${change(old, state)}` })
  }, [state])

  // In fullscreen the bar goes away with the mouse. Players keep the mouse to themselves, so then something clear lies on top to notice it.
  const [quiet, setQuiet] = useState(false), timer = useRef(0)
  const wake = () => { setQuiet(false); clearTimeout(timer.current); if (full) timer.current = window.setTimeout(() => setQuiet(true), 2800) }
  useEffect(() => { wake(); return () => clearTimeout(timer.current) }, [full])
  const hidden = quiet && full && state.playing && steered
  return (
    <div className={`wr-stage ${hidden ? 'quiet' : ''}`} onPointerMove={full ? wake : undefined} onPointerDown={full ? wake : undefined} onKeyDown={full ? wake : undefined}>
      <Glow key={state.video?.id} show={show} remote={remote} />
      <div className="wr-card">
        <div className="picture" onClick={e => { if ((e.target as Element).matches('video, .hum, .shield')) toggle(state, remote.current) }} onDoubleClick={e => { if (document.fullscreenEnabled && (e.target as Element).matches('video, .hum, .shield')) onFull() }}>
          {!state.video ? <div className="idle"><button type="button" className="wr-big" aria-label="Paste a link" onClick={onAsk}><Play size={34} fill="currentColor" /></button>
            <div><small>Nothing is on</small><b>What are we watching?</b><p>Paste a link above, or drop a link or a file here. It starts for everyone here.</p></div></div>
            : !show ? <div className="state"><p className="dim">This link can’t be played here.</p></div>
            : <>
              <Playing key={`${state.video.id}${show.site === 'YouTube' ? own : ''}`} roomId={room.id} video={state.video} show={show} more={room.queue.length > 0} remote={remote} onTitle={onTitle} />
              {show.audio && <div className={`hum ${state.playing ? 'on' : ''}`}><span>{Array.from({ length: 24 }, (_, i) => <i key={i} />)}</span></div>}
              {steered && !state.playing && <button type="button" className="wr-big" aria-label="Play for everyone" onClick={() => toggle(state, remote.current)}><Play size={34} fill="currentColor" /></button>}
              {hidden && <div className="shield" />}
              {!steered && !/(channel=|kick\.com)/.test(show.src) && <p className="alone">This site’s player can’t be kept in step. Everyone presses play themselves.</p>}
            </>}
          {said && <p className="said" key={said.rev} role="status">{said.text}</p>}
          {!chat && <Passing room={room} />}
          {dragging && <div className="land" onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }} onDrop={drop}><ListPlus size={26} />Drop to watch it together</div>}
        </div>
        {state.video && show && <Controls state={state} remote={remote} steered={steered} loudness={site !== 'twitch'} onNext={onNext} full={full} onFull={onFull} chat={chat} onChat={onChat} />}
      </div>
    </div>
  )
}
