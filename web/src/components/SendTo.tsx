/** Where something sent to VoidSync from elsewhere goes: a chat, a folder or a board. What it is: state/parcel.ts. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, Folder, Images, LayoutDashboard, Link2, MessageCircle, Star, UsersRound, X } from 'lucide-react'
import type { Art } from '../../../shared/types.ts'
import { errorText } from '../lib/api.ts'
import { useCompanion } from '../lib/companion.ts'
import { fits } from '../lib/crowd.ts'
import { go } from '../lib/go.ts'
import { useOverlay } from '../lib/overlay.ts'
import type { Source } from '../lib/pictures.ts'
import { asPng, prepare, upload, naming } from '../lib/upload.ts'
import { addToAlbum, useAlbums } from '../state/albums.ts'
import { addBlock, allBoards, AWAY, boardOf, everything, flyTo, switchBoard, toWorld, useBoard } from '../state/board.ts'
import { deskId } from '../state/desks.ts'
import { dropFrames } from '../state/frames.ts'
import { addPictures, bindGallery } from '../state/galleries.ts'
import { putInFolder, useLibrary } from '../state/library.ts'
import { fromCompanion, fromShare, useParcel, type Parcel } from '../state/parcel.ts'
import { useSession } from '../state/session.ts'
import { openDm, recent, sendMessage, titleOf, useSocial, writable } from '../state/social.ts'
import { toast } from '../state/ui.ts'
import { Avatar, IconButton, Segmented, Toggle } from './ui.tsx'
import './send-to.css'

type Where = 'chats' | 'folders' | 'boards'
interface Place { id: string; name: string; detail?: string; face?: { displayName: string; hue: number; avatar: string | null }; icon?: ReactNode; send: () => Promise<unknown>; /** Shows it there. */ open?: () => void }
const byArtist = (a: Art) => ({ urls: [a.full, a.thumb], title: `${a.title} by ${a.artist}`, art: a, link: a.url, explicit: a.explicit })

function places(where: Where, p: Parcel, words: string, explicit: boolean): Place[] {
  const { friends, conversations } = useSocial.getState(), me = useSession.getState().me!.id, { art } = p
  const sources: Source[] = art ? [byArtist(art)] : p.files.map(file => ({ file, ...(explicit && { explicit }) }))
  if (where === 'chats') {
    const into = (id: number) => async () => {
      if (art) return void await sendMessage(id, words, { art })
      const said = [words, !p.files.length && p.link].filter(Boolean).join('\n')
      for (const [i, file] of p.files.entries()) {
        const r = await prepare(file).then(r => asPng(r, useSession.getState().features.maxUpload))
        try { const { id: up } = await upload<{ id: string }>('POST', `/conversations/${id}/files?w=${r.w}&h=${r.h}${naming(file.name)}`, r.blob); await sendMessage(id, i ? '' : said, { file: up, ...(explicit && { explicit }) }) } finally { if (r.preview) URL.revokeObjectURL(r.preview) }
      }
      if (!p.files.length) await sendMessage(id, said)
    }
    return [
      ...recent(conversations.filter(c => writable(c, me, friends))).map((c): Place => { const other = c.type === 'dm' ? c.members.find(m => m.id !== me) : undefined; return { id: other ? `f${other.id}` : `c${c.id}`, name: titleOf(c, me), detail: other ? `@${other.username}` : `${c.members.length} people`, ...(other ? { face: other } : { icon: <UsersRound size={18} /> }), send: into(c.id), open: () => go(`chat:${c.id}`) } }),
      ...friends.filter(f => !conversations.some(c => c.type === 'dm' && c.members.some(m => m.id === f.id))).map((f): Place => ({ id: `f${f.id}`, name: f.displayName, detail: `@${f.username}`, face: f, send: async () => { const id = await openDm(f.id); if (id) await into(id)() } })),
    ]
  }
  const boards = allBoards(), nameOf = (id: string) => boards.find(b => b.id === id)?.name
  if (where === 'folders') return [
    ...(art ? [
      { id: 'saved', name: 'Collection', detail: 'Without a folder', icon: <Star size={18} />, send: () => putInFolder(art, null) },
      ...useLibrary.getState().folders.map((f): Place => ({ id: `l${f.id}`, name: f.name, detail: 'In your collection', icon: <Folder size={18} />, send: () => putInFolder(art, f.id, false) })),
      ...Object.values(useAlbums.getState().albums).map((a): Place => ({ id: `a${a.id}`, name: a.name, detail: 'Shared folder', icon: <UsersRound size={18} />, send: () => addToAlbum(a.id, art) })),
    ] : []),
    ...(sources.length ? Object.values(everything()).filter(b => b.type === 'gallery' && boardOf(b) !== AWAY).map((b): Place => ({ id: b.id, name: b.title || 'Gallery', detail: `Gallery on ${nameOf(boardOf(b))}`, icon: <Images size={18} />,
      send: async () => addPictures(await bindGallery(b.id, deskId(b.board), Number(b.config.id) || null), sources), open: () => { switchBoard(boardOf(b)); setTimeout(() => flyTo(b), 60) } })) : []),
  ]
  return boards.map((b): Place => ({ id: b.id, name: b.name, detail: deskId(b.id) ? 'Shared board' : undefined, icon: <LayoutDashboard size={18} />, send: async () => {
    if (b.id !== useBoard.getState().board) { switchBoard(b.id); await new Promise(r => setTimeout(r, 350)) }
    const at = toWorld(innerWidth / 2, innerHeight / 2)
    if (sources.length) return dropFrames(sources, at)
    const name = p.title.replace(/[[\]]/g, '')
    if (!addBlock('note', { text: name ? `[${name}](${p.link})` : p.link }, at)) throw new Error('This board is full.')
  } }))
}

function Preview({ p }: { p: Parcel }) {
  const shows = useSession(s => s.me!.explicit), [src, setSrc] = useState('')
  useEffect(() => { if (!p.files[0]) return; const u = URL.createObjectURL(p.files[0]); setSrc(u); return () => URL.revokeObjectURL(u) }, [p.files])
  const hidden = p.art?.explicit && !shows, video = p.files[0]?.type.startsWith('video/')
  return <div className="parcel">
    {src ? video ? <video src={src} muted /> : <img src={src} alt="" className={hidden ? 'veiled' : ''} /> : <i><Link2 size={22} /></i>}
    <div><b>{p.art ? `${p.art.title} by ${p.art.artist}` : p.files.length > 1 ? `${p.files.length} files` : p.title || p.files[0]?.name || 'Link'}</b>{p.link && <small>{p.link.replace(/^https?:\/\/(www\.)?/, '')}</small>}</div></div>
}

export function SendTo() {
  const p = useParcel(s => s.now), sent = useCompanion(s => s.sent), version = useCompanion(s => s.version)
  // After signing in, so nothing is lost at the door.
  useEffect(() => { void fromShare() }, [])
  useEffect(() => { void fromCompanion() }, [sent, version])
  return p ? <Dialog p={p} /> : null
}
function Dialog({ p }: { p: Parcel }) {
  const dialog = useRef<HTMLDialogElement>(null), [where, setWhere] = useState<Where>('chats'), [q, setQ] = useState(''), [words, setWords] = useState(''), [explicit, setExplicit] = useState(false)
  const [state, setState] = useState<Record<string, 'busy' | 'done'>>({})
  const chats = useSocial(s => s.conversations), folders = useLibrary(s => s.folders), albums = useAlbums(s => s.albums), blocks = useBoard(s => s.order), key = `${chats.length}/${folders.length}/${Object.keys(albums).length}/${blocks.length}`
  const all = useMemo(() => places(where, p, words.trim(), explicit), [where, p, words, explicit, key]), list = all.filter(x => fits(q, x.name, x.detail)), close = () => useParcel.setState({ now: null })
  useOverlay(dialog, true, close)
  async function send(x: Place) {
    setState(s => ({ ...s, [x.id]: 'busy' }))
    try {
      await x.send(); setState(s => ({ ...s, [x.id]: 'done' }))
      if (where === 'boards') return close()
      toast(where === 'chats' ? `Sent to ${x.name}.` : `Added to “${x.name}”.`, x.open && { label: 'Open', run: () => { close(); x.open!() } })
    } catch (e) { setState(({ [x.id]: _, ...s }) => s); toast(errorText(e)) }
  }
  return (
    <dialog ref={dialog} className="send-to" aria-labelledby="send-to" onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === e.currentTarget) close() }}><div>
      <header><h2 id="send-to">Send it where?</h2><IconButton label="Close" onClick={close}><X size={19} /></IconButton></header>
      <Preview p={p} />
      <Segmented label="Where to" value={where} onChange={w => { setWhere(w); setQ('') }} options={[['chats', 'Chats'], ['folders', 'Folders'], ['boards', 'Boards']]} />
      {where === 'chats' && <input value={words} maxLength={2000} placeholder="Say something about it" aria-label="Message" onChange={e => setWords(e.target.value)} />}
      {all.length > 7 && <input type="search" value={q} placeholder="Search" aria-label="Search" onChange={e => setQ(e.target.value)} />}
      <ul>{list.map(x => <li key={x.id}><button type="button" disabled={!!state[x.id]} onClick={() => void send(x)}>
        {x.face ? <Avatar user={x.face} size={34} /> : <i>{x.icon}</i>}<span><b>{x.name}</b>{x.detail && <small>{x.detail}</small>}</span>
        <em>{state[x.id] === 'busy' ? 'Sending…' : state[x.id] === 'done' ? <><Check size={15} />Done</> : where === 'chats' ? 'Send' : 'Add'}</em></button></li>)}</ul>
      {!all.length && <p className="dim none">{where === 'chats' ? <><MessageCircle size={18} />No chats yet. Add a friend first.</> : p.files.length ? 'Folders hold artworks from Danbooru, Gelbooru, Pixiv and Pinterest. For other pictures, add a gallery block to a board. It shows up here then.' : 'Folders only take pictures. Links fit into a chat or onto a board.'}</p>}
      {p.files.length > 0 && !p.art && where !== 'boards' && <Toggle label="Mark as explicit" on={explicit} onChange={setExplicit} />}
    </div></dialog>
  )
}
