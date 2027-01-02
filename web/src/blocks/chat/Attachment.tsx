import { useEffect, useState } from 'react'
import { Copy, Drama, EyeOff, Film, Footprints, Wallpaper, FolderDown, FolderHeart, GalleryThumbnails, Hourglass, ImageOff, Images, ListChecks, ListOrdered, Maximize2, PencilLine, Play, ScanSearch, RadioTower, Target, TvMinimalPlay, UsersRound, type LucideIcon } from 'lucide-react'
import type { Art, Attachment as Shared, Joint, Piece } from '../../../../shared/types.ts'
import { SaveButton } from '../../components/SaveButton.tsx'
import { errorText } from '../../lib/api.ts'
import { joinRoom, needRooms, openRoom, useRooms } from '../../state/rooms.ts'
import { joinAlbum, openAlbum, useAlbums } from '../../state/albums.ts'
import { joinList, needLists, openList, useLists } from '../../state/lists.ts'
import { desks } from '../../state/desks.ts'
import { countdowns, drawings, games } from '../../state/joints.ts'
import { tiers } from '../../state/tiers.ts'
import { inApp } from '../../state/app.ts'
import { isStacked, showArtist } from '../../state/board.ts'
import { focusWith, timeOf } from '../../state/focus.ts'
import { useSocial } from '../../state/social.ts'
import { useNow } from '../../lib/time.ts'
import { go as goTo } from '../../lib/go.ts'
import { follow, nameIn, needTours, useTours } from '../../state/tours.ts'
import { useSession } from '../../state/session.ts'
import { toast, useUI } from '../../state/ui.ts'
import { dragArt, dragPic } from '../../lib/drag.ts'
import { artItems, copyItem, offer, openOne, type Section } from '../../lib/menu.ts'
import { usePull } from '../../lib/pull.ts'
import { useThumb } from '../../lib/thumb.ts'
import { wearing } from '../../lib/background.ts'
import { canCopyPictures, copyPicture, picture, savePicture } from '../../lib/save.ts'
import { show } from '../../lib/inside.ts'
import { FavoriteGif } from './GifPicker.tsx'
import { Sent, stickerItem } from './Stickers.tsx'
import { Stack } from './Stack.tsx'

const copied = (src: string) => void copyPicture(src).then(() => toast('Picture copied.'), e => toast(errorText(e)))
/** What a right-click on a shared file offers. */
/** Where a picture opens. Some stay on their website. */
export const placeOf = (a: { src: string }) => (a.src.startsWith('/') ? `${location.origin}${a.src}` : a.src)
export const fileItems = (a: Extract<Piece, { kind: 'image' | 'video' }>, view: () => void): Section => !a.src.startsWith('/') ? [{ label: 'View picture', icon: Maximize2, run: view }, copyItem('Copy link', a.src)] : [a.kind === 'image' && { label: 'View picture', icon: Maximize2, run: view },
  a.kind === 'image' && canCopyPictures() && { label: 'Copy picture', icon: Copy, run: () => copied(a.src) },
  { label: a.kind === 'video' ? 'Download video' : 'Download picture', icon: FolderDown, run: () => void savePicture(a.src, a.title).catch(() => {}) },
  a.kind === 'image' && { label: 'Find its source', icon: ScanSearch, run: () => useUI.setState({ source: picture(a.src) }) }, a.kind === 'image' && stickerItem(a.src, a.title), a.kind === 'image' && (!isStacked() || inApp()) && { label: 'Use as background', icon: Wallpaper, run: () => wearing(picture(a.src)) }]
const widthOf = (a: { w: number; h: number }) => Math.max(90, Math.min(300, a.w, (320 * a.w) / a.h))
/** Shared media keeps its place while loading, so the chat never jumps. */
export function Attachment({ a, mine, onShow }: { a: Shared; mine: boolean; /** Something was uncovered, so what's below it can be used. */ onShow?: () => void }) {
  const open = useSession(s => !!s.me?.explicit)
  if (a.kind === 'stack') return <Stack items={a.items} open={open || mine} />
  if ('explicit' in a && a.explicit && !open && !mine) return <Veiled a={a} onShow={onShow} />
  return <Bare a={a} />
}
/** What was uncovered stays so until the page is loaded again. */
export const uncovered = new Set<string>()
/** Pictures and videos. What can be done with them stands in a row under them, not on top. */
export const isMedia = (a: Shared | null | undefined) => !!a && ['art', 'image', 'video', 'gif', 'sticker', 'stack'].includes(a.kind)
/** Keeping what someone shared, and more by its artist. Several in one message each have a star of their own, see Stack.tsx. */
export function MediaActions({ a, mine }: { a: Shared; mine: boolean }) {
  const open = useSession(s => !!s.me?.explicit)
  if ('explicit' in a && a.explicit && !open && !mine && !uncovered.has((a as { src: string }).src)) return null
  if (a.kind === 'gif') return <FavoriteGif gif={a} />
  if (a.kind === 'image' && a.src.startsWith('/') && canCopyPictures()) return <button type="button" aria-label="Copy picture" title="Copy picture" onMouseDown={e => e.preventDefault()} onClick={() => copied(a.src)}><Copy size={15} /></button>
  if (a.kind !== 'art' || !a.art) return null
  const { art } = a
  return <><SaveButton art={art} />{art.artistKey && <button type="button" className="works" aria-label="Check artist’s other works" title={`Check ${art.artist}’s other works`} onClick={() => showArtist(art)}><Images size={15} />Artist’s works</button>}</>
}
/** Explicit, and this person hasn't turned that on: blurred, with a warning. Nothing below reacts until it's uncovered. */
function Veiled({ a, onShow }: { a: Shared & { src: string }; onShow?: () => void }) {
  const [on, setOn] = useState(() => !uncovered.has(a.src))
  if (!on) return <Bare a={a} />
  return (
    <div className="veiled">
      <div inert aria-hidden><Bare a={a} /></div>
      <div className="warning"><EyeOff size={20} /><b>Explicit {a.kind === 'video' ? 'video' : 'image'}</b><small>For adults only</small>
        <button type="button" className="btn" onClick={() => { uncovered.add(a.src); setOn(false); onShow?.() }}>Show it</button></div>
    </div>
  )
}
function Bare({ a }: { a: Shared }) {
  if (a.kind === 'stack') return null
  if (a.kind === 'list') return <ListInvite a={a} />
  if (a.kind === 'room') return <RoomInvite a={a} />
  if (a.kind === 'album') return <AlbumInvite a={a} />
  if (a.kind === 'drawing' || a.kind === 'countdown' || a.kind === 'game' || a.kind === 'tier' || a.kind === 'desk') return <JointInvite a={a} />
  if (a.kind === 'gallery') return <div className="shared invite"><GalleryThumbnails size={22} /><span><b>{a.title}</b><small>Galleries are shared on shared boards now</small></span></div>
  if (a.kind === 'sticker') return <Sent a={a} />
  if (a.kind === 'focus') return <FocusInvite a={a} />
  if (a.kind === 'tour') return <TourInvite a={a} />
  // From before 1.85.
  if ((a.kind as string) === 'duel') return <div className="shared invite"><ImageOff size={22} /><span><b>{(a as { title: string }).title}</b><small>Art duels are gone from VoidSync</small></span></div>
  // Drawn by the message, which has the votes.
  if (a.kind === 'poll') return null
  // From a newer VoidSync than this page. One message must never take the whole chat down.
  if (typeof (a as { src?: unknown }).src !== 'string') return <div className="shared invite"><ImageOff size={22} /><span><b>{(a as { title?: string }).title || 'Something new'}</b><small>Reload VoidSync to see this</small></span></div>
  return a.kind === 'art' && a.art ? <Post art={a.art} /> : <Media a={a} />
}

/** Artwork someone shared, with everything the block it came from knows about it. */
function Post({ art }: { art: Art }) {
  const shown = useThumb(art.thumb, 320, true), { failed } = shown, pull = usePull(art.video ? undefined : art.full, shown)
  const open = openOne(art)
  return (
    <div className="shared post" style={{ width: Math.max(200, widthOf(art)) }} draggable onDragStart={e => dragArt(e, art)} onContextMenu={e => offer(e, ...artItems(art, open))}>
      <button type="button" className="open" aria-label={`${art.title} by ${art.artist}. Show tags and details`} onClick={open}>
        <span className="pic" style={{ aspectRatio: Math.max(0.62, art.w / art.h) }}>{failed ? <small>The picture didn’t load</small> : <img {...pull} alt="" draggable={pull.className ? undefined : false} referrerPolicy="no-referrer" />}{art.video && <span className="clip-mark"><Play size={24} /></span>}</span>
        <span className="about"><b>{art.title}</b><small>{art.artist}{art.tags.length > 0 && `, ${art.tags.length} tags`}</small></span>
      </button>
    </div>
  )
}

/** A checklist or watchroom someone shared. Opening it joins. */
function ListInvite({ a }: { a: Extract<Shared, { kind: 'list' }> }) {
  const list = useLists(s => s.lists[a.list]), loaded = useLists(s => s.loaded)
  useEffect(needLists, [])
  return <Invite icon={ListChecks} name={list?.name ?? a.title} about={list ? `${list.items.filter(i => i.done).length} of ${list.items.length} done` : 'Checklist'}
    on={!!list} loaded={loaded} open={async () => openList(list ? a.list : await joinList(a.code))} />
}
function RoomInvite({ a }: { a: Extract<Shared, { kind: 'room' }> }) {
  const room = useRooms(s => s.rooms[a.room]), loaded = useRooms(s => s.loaded)
  useEffect(needRooms, [])
  return <Invite icon={a.radio ? RadioTower : TvMinimalPlay} name={room?.name ?? a.title} about={room?.here.length ? `${room.here.length} ${a.radio ? 'listening' : 'watching'} now` : a.radio ? 'Radio' : 'Watchroom'}
    on={!!room} loaded={loaded} open={async () => openRoom(room ? a.room : await joinRoom(a.code))} />
}
function AlbumInvite({ a }: { a: Extract<Shared, { kind: 'album' }> }) {
  const album = useAlbums(s => s.albums[a.album]), loaded = useAlbums(s => s.loaded)
  return <Invite icon={FolderHeart} name={album?.name ?? a.title} about={album ? `${album.count} artwork${album.count === 1 ? '' : 's'}` : 'Shared folder'}
    on={!!album} loaded={loaded} open={async () => openAlbum(album ? a.album : await joinAlbum(a.code))} />
}
type Joined = Extract<Shared, { kind: 'drawing' | 'countdown' | 'game' | 'tier' | 'desk' }>
const JOINED = { drawing: { icon: PencilLine, about: 'Drawing board', store: drawings }, countdown: { icon: Hourglass, about: 'Countdown', store: countdowns }, game: { icon: Drama, about: 'Guess the character', store: games }, tier: { icon: ListOrdered, about: 'Tier list', store: tiers }, desk: { icon: UsersRound, about: 'Shared board', store: desks } }
function JointInvite({ a }: { a: Joined }) {
  const { icon, about } = JOINED[a.kind], store = JOINED[a.kind].store as typeof drawings, id = (a as any)[a.kind] as number
  const it: Joint | undefined = store.use(s => s.all[id]), loaded = store.use(s => s.loaded)
  useEffect(store.need, [])
  return <Invite icon={icon} name={it?.name ?? a.title} about={it && it.members.length > 1 ? `${about}, ${it.members.length} people` : about} on={!!it} loaded={loaded} open={async () => store.open(it ? id : await store.join(a.code))} />
}
/** Someone shows people around a shared board. Whoever isn't on it joins it first. */
function TourInvite({ a }: { a: Extract<Shared, { kind: 'tour' }> }) {
  const desk = desks.use(s => s.all[a.desk]), loaded = desks.use(s => s.loaded), { all, following, loaded: known } = useTours(), me = useSession(s => s.me!.id), tour = all[a.desk], [busy, setBusy] = useState(false)
  useEffect(() => { desks.need(); needTours() }, [])
  const own = tour?.by === me, over = !!desk && known && !tour, on = following === a.desk
  const go = () => { setBusy(true); (async () => { if (over) return desks.open(a.desk); if (!desk) await desks.join(a.code); await follow(a.desk) })().catch(e => toast(errorText(e))).finally(() => setBusy(false)) }
  return (
    <div className="shared invite"><Footprints size={22} />
      <span><b>{over ? `Tour of ${a.title}` : `Come along: ${a.title}`}</b><small>{over ? 'This tour is over' : tour ? `${tour.followers.length ? `${tour.followers.length} following ${own ? 'you' : nameIn(a.desk, tour.by)}` : 'Tour of a shared board, live now'}` : 'Tour of a shared board'}</small></span>
      {!own && !on && <button type="button" className={`btn ${over ? '' : 'primary'}`} disabled={busy || !loaded} onClick={go}>{over ? 'Open board' : desk ? 'Follow' : 'Join and follow'}</button>}</div>
  )
}
/** A friend asks someone along. Open for as long as that friend is still at it. */
function FocusInvite({ a }: { a: Extract<Shared, { kind: 'focus' }> }) {
  const me = useSession(s => s.me!), host = useSocial(s => s.friends.find(f => f.id === a.by)?.focus), own = a.by === me.id, [busy, setBusy] = useState(false), now = useNow()
  const session = own ? me.focus : host, live = session?.group === a.group && session.until > now ? session : null, on = me.focus?.group === a.group, text = live ? live.text : a.title
  return (
    <div className="shared invite"><Target size={22} />
      <span><b>{text || 'Focus along'}</b><small>{live ? `${text ? 'Focus along until' : 'Until'} ${timeOf(live.until)}` : 'This focus time is over'}</small></span>
      {live && <button type="button" className="btn primary" disabled={busy} onClick={() => { if (on) return goTo('focus'); setBusy(true); void focusWith(a.by).then(done => { setBusy(false); if (done) goTo('focus') }) }}>{on ? 'Open' : 'Join'}</button>}</div>
  )
}
function Invite({ icon: Icon, name, about, on, loaded, open }: { icon: LucideIcon; name: string; about: string; on: boolean; loaded: boolean; open: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const go = () => { setBusy(true); open().catch(e => toast(errorText(e))).finally(() => setBusy(false)) }
  return (
    <div className="shared invite"><Icon size={22} />
      <span><b>{name}</b><small>{about}</small></span>
      <button type="button" className="btn primary" disabled={busy || !loaded} onClick={go}>{on ? 'Open' : 'Join'}</button></div>
  )
}

function Media({ a }: { a: Exclude<Shared, { kind: 'list' | 'room' | 'album' | 'poll' | 'drawing' | 'countdown' | 'game' | 'tier' | 'desk' | 'gallery' | 'sticker' | 'tour' | 'focus' | 'stack' }> }) {
  const shown = useThumb((a.kind === 'image' && a.thumb) || a.src, 320, true), { failed } = shown, pull = usePull(a.kind === 'video' ? undefined : a.src, shown)
  const [gone, setGone] = useState(false)
  if (failed && a.kind === 'art') return <p><a href={a.link} target="_blank" rel="noreferrer">{a.title || 'Open the artwork'}</a></p>
  if (gone && a.kind === 'video') return (
    <div className="shared invite"><Film size={22} /><span><b>Video</b><small>Can’t play here</small></span>
      <button type="button" className="btn" onClick={() => void savePicture(a.src, a.title).catch(e => toast(errorText(e)))}>Download</button></div>)
  if (failed || gone) return <p className="dim">This {a.kind === 'video' ? 'video' : 'image'} {a.src.startsWith('/') ? 'isn’t available anymore' : 'didn’t load'}.</p>
  const img = <img {...pull} alt={a.title || 'Shared image'} referrerPolicy="no-referrer" />
  const view = () => show({ kind: 'image', src: a.src, title: a.title, url: a.kind === 'art' ? a.link : placeOf(a) })
  return (
    <div className="shared" style={{ width: widthOf(a), aspectRatio: `${a.w}/${a.h}` }} draggable={a.kind !== 'video'}
      onDragStart={e => { if (a.kind !== 'video') dragPic(e, { src: a.src, title: a.title, ...('explicit' in a && a.explicit && { explicit: true }), ...(a.kind === 'art' && { link: a.link }) }) }}
      onContextMenu={e => { if (a.kind === 'image' || a.kind === 'video') offer(e, fileItems(a as Extract<Piece, { kind: 'image' | 'video' }>, view)) }}>
      {a.kind === 'video' ? <video src={a.src} controls preload="metadata" playsInline onLoadedMetadata={e => { if (!e.currentTarget.videoWidth) setGone(true) }} onError={() => setGone(true)} />
        : a.kind === 'gif' ? img
        : <button type="button" aria-label={a.title || 'View picture'} title={a.title} onClick={view}>{img}</button>}
    </div>
  )
}
