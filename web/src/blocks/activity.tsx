/** What friends saved, watched and finished, anime included. Only those who chose to share it are here. */
import { useEffect, useState } from 'react'
import { Clapperboard, ListChecks, Play, Star, UserRound } from 'lucide-react'
import type { Activity, Share } from '../../../shared/types.ts'
import { SaveButton } from '../components/SaveButton.tsx'
import { showCard } from '../components/ProfileCard.tsx'
import { Shares } from '../components/Shares.tsx'
import { Avatar, Segmented } from '../components/ui.tsx'
import { dragArt } from '../lib/drag.ts'
import { artItems, copyItem, offer, openOne, shareItem } from '../lib/menu.ts'
import { useRemoteImage } from '../lib/remoteImage.ts'
import { blendOf, streamerIn, useStreamer } from '../lib/streamers.ts'
import { relative, useNow } from '../lib/time.ts'
import { needActivity, useActivity } from '../state/activity.ts'
import { playVideo } from '../state/board.ts'
import { useSession } from '../state/session.ts'
import { called } from '../state/social.ts'
import { Named } from '../components/flair/Named.tsx'
import type { BlockProps } from './registry.ts'
import './activity.css'

type Show = Share | 'all'
export function View({ config, setConfig, block }: BlockProps) {
  const { list, loaded } = useActivity(), now = useNow(), sharing = useSession(s => s.me!.shares.length > 0), show: Show = config.show ?? 'all'
  const [asking, setAsking] = useState(false)
  useEffect(needActivity, [])
  const items = show === 'all' ? list : list.filter(a => a.kind === show)
  return (
    <div className="activity">
      <div className="activity-top"><Segmented<Show> label={`Show ${block.id}`} value={show} onChange={show => setConfig({ show })} options={[['all', 'All'], ['saved', 'Saved'], ['watched', 'Watched'], ['finished', 'Finished'], ['anime', 'Animes']]} /></div>
      <div className="scroll">
        {!sharing && !config.quiet && <div className="offer"><p><b>Your friends don’t see anything of you here.</b> You can share what you save, watch or finish, and the anime you watch. Nothing is shared until you turn it on.</p>
          {asking ? <><Shares /></> : <div className="row"><button className="btn primary" onClick={() => setAsking(true)}>Choose what to share</button><button className="btn" onClick={() => setConfig({ quiet: true })}>Not now</button></div>}</div>}
        {items.map(a => <Entry key={a.id} a={a} now={now} />)}
        {loaded && !items.length && <div className="state"><p>Nothing yet.</p><p className="dim">Friends who share what they do show up here. It’s off for everyone until they turn it on.</p></div>}
      </div>
    </div>
  )
}
const DID: Record<Share, string> = { saved: 'saved', watched: 'watched', finished: 'finished', anime: 'watched' }, ICON = { saved: Star, watched: Play, finished: ListChecks, anime: Clapperboard }
export function Entry({ a, now }: { a: Activity; now: number }) {
  const Icon = ICON[a.kind], youtube = a.url?.match(/(?:[?&]v=|youtu\.be\/|\/(?:shorts|live|embed)\/)([\w-]{11})(?![\w-])/)?.[1]
  return (
    <article onContextMenu={e => offer(e, a.art ? [] : a.url ? [{ label: 'Play', icon: Play, run: () => playVideo(a.url!) }, shareItem({ body: a.url }), copyItem('Copy link', a.url)] : [])}>
      <button type="button" className="who" aria-label={`Profile of ${called(a.user)}`} onClick={e => showCard(a.user, e.currentTarget)}><Avatar user={a.user} size={32} /></button>
      <div><p><b><Named user={a.user} name={called(a.user)} /></b> {a.kind === 'anime' ? <>{a.state === 'finished' ? 'finished' : a.episode ? `watched episode ${a.episode} of` : 'started'} <b>{a.title}</b></> : <>{DID[a.kind]} {a.kind === 'finished' && <><b>{a.title}</b> on “{a.place}”</>}</>}<small><Icon size={12} />{relative(a.at, now)}</small></p>
        {a.art && <Picture art={a.art} />}
        {a.kind === 'anime' && a.cover && <img className="cover" src={a.cover} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" />}
        {a.url && <button type="button" className="clip" title="Play it on this board" onClick={() => playVideo(a.url!)}>
          <span>{youtube ? <img src={`https://i.ytimg.com/vi/${youtube}/mqdefault.jpg`} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <Channel name={streamerIn(a.url)} />}</span><b>{a.title || a.url.replace(/^https?:\/\/(www\.)?/, '')}</b></button>}</div>
    </article>
  )
}
/** The banner of a channel on Twitch, or its picture on a gradient of that picture's colours. */
function Channel({ name }: { name: string | null }) {
  const s = useStreamer(name), [broken, setBroken] = useState<string[]>([]), ok = (u?: string | null) => (u && !broken.includes(u) ? u : null), banner = ok(s?.banner), avatar = ok(s?.avatar), [blend, setBlend] = useState<string | null>(null)
  useEffect(() => { let here = true; setBlend(null); if (!banner && avatar) void blendOf(avatar).then(b => { if (here) setBlend(b) }); return () => { here = false } }, [banner, avatar])
  const lost = (u: string) => () => setBroken(b => [...b, u])
  if (banner) return <img src={banner} alt="" loading="lazy" referrerPolicy="no-referrer" onError={lost(banner)} />
  if (!avatar) return <Play size={18} />
  return <i className="channel" style={blend ? { background: blend } : undefined}>{!blend && <img className="haze" src={avatar} alt="" referrerPolicy="no-referrer" />}<img src={avatar} alt="" loading="lazy" referrerPolicy="no-referrer" onError={lost(avatar)} /></i>
}
export function Picture({ art }: { art: NonNullable<Activity['art']> }) {
  const explicit = useSession(s => !!s.me?.explicit), [bare, setBare] = useState(false), hidden = !!art.explicit && !explicit && !bare
  const { src, failed, onError } = useRemoteImage(art.thumb), open = openOne(art)
  return (
    <div className={`art ${hidden ? 'veil' : ''}`} draggable={!hidden} onDragStart={e => dragArt(e, art)} onContextMenu={e => offer(e, ...artItems(art, hidden ? undefined : open))}>
      <button type="button" aria-label={hidden ? 'Explicit picture. Show it' : `${art.title} by ${art.artist}`} onClick={() => (hidden ? setBare(true) : open())}>
        {failed ? <span className="dim">The picture didn’t load</span> : <img src={src} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" onError={onError} />}{hidden && <em>Explicit. Show it</em>}</button>
      {!hidden && <SaveButton art={art} />}
    </div>
  )
}
export const Settings = (_: BlockProps) => <div className="field"><span className="label"><UserRound size={14} /> What my friends see</span><Shares /><small>Turning one off also takes back what was shared before.</small></div>
