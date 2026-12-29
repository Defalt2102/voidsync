/** The message box: text, GIFs, and files dropped, pasted or picked. */
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { flushSync } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { BarChart3, EyeOff, Film, Image, Pencil, Plus, Reply, SendHorizontal, Smile, Footprints, Sticker, X } from 'lucide-react'
import { EVERYONE } from '../../../../shared/mentions.ts'
import type { Gif, Message, Outgoing, Pic, RoomNote, User } from '../../../../shared/types.ts'
import { EmojiPicker } from '../../components/EmojiPicker.tsx'
import { IconButton, spring } from '../../components/ui.tsx'
import { errorText } from '../../lib/api.ts'
import { artsIn, NOTE, PIC } from '../../lib/drag.ts'
import { fetchSource } from '../../lib/pictures.ts'
import { fromSite, starOf } from '../../lib/star.ts'
import { useDraft } from '../../lib/drafts.ts'
import { gifSent } from '../../lib/klipy.ts'
import { sendLive } from '../../lib/live.ts'
import type { Spot } from '../../lib/popover.ts'
import { imageUrl } from '../../lib/remoteImage.ts'
import { picture } from '../../lib/save.ts'
import { asPng, filesIn, prepare, smallCopy, upload, naming } from '../../lib/upload.ts'
import { useSession } from '../../state/session.ts'
import { editMessage, gist, sendMessage } from '../../state/social.ts'
import { isStacked, useBoard } from '../../state/board.ts'
import { deskId, desks } from '../../state/desks.ts'
import { startTour } from '../../state/tours.ts'
import { sendNote } from '../../state/notes.ts'
import { toast } from '../../state/ui.ts'
import { encode, findEmotes, typed } from '../../state/emotes.ts'
import { matching, Mentions, typing, type Choice } from './Mentions.tsx'
import { postIn, type XPost } from '../../lib/posts.ts'
import { XLogo } from '../XLogo.tsx'
import { GifPicker, type Tab } from './GifPicker.tsx'
import { PollForm } from './Poll.tsx'
import { openMenu } from '../../lib/menu.ts'
import { inWords } from '../../../../shared/emotes.ts'

export interface Handle { drop: (data: DataTransfer) => void; focus: () => void }
interface Item { key: number; preview: string; video: boolean; part: number; explicit?: boolean; out?: Outgoing; /** A post on X. It's sent as its link, and shown as itself. */ post?: XPost; stop: AbortController }
let keys = 0
const free = (i: Item) => { i.stop.abort(); if (i.preview.startsWith('blob:')) URL.revokeObjectURL(i.preview) }

export function Composer({ chatId, people, everyone, focus, reply, replyName, editing, onReply, onEdit, onEditLast, onSent, room, ref }: {
  chatId: number; /** It's a watchroom's chat, so `chatId` is that room: shorter, without polls and pings. */ room?: boolean; people: User[]; /** May ping everyone, as this group's owner. */ everyone?: boolean; focus: number; reply: Message | RoomNote | null; replyName: string | null; editing: Message | null; onEdit: (m: Message | null) => void; onEditLast: () => void; onReply: (m: any) => void; onSent: () => void; ref: Ref<Handle>
}) {
  const [emoji, setEmoji] = useState<Spot | null>(null)
  const [text, setText] = useDraft(`${room ? 'room' : 'chat'}-${chatId}`)
  const [items, setItems] = useState<Item[]>([])
  const [gifs, setGifs] = useState<Tab | boolean>(false), [poll, setPoll] = useState(false)
  const [sending, setSending] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null)
  const live = useRef(items)
  live.current = items
  const most = room ? 500 : 2000, post = room ? sendNote : sendMessage
  const max = useSession(s => s.features.maxUpload)
  const focusBox = () => box.current?.focus({ preventScroll: true })
  useEffect(() => { if (focus) focusBox() }, [focus])
  useEffect(() => () => live.current.forEach(free), [])
  // What was being written waits until the edit is done.
  const draft = useRef('')
  useEffect(() => {
    if (!editing) return
    draft.current = text; setText(inWords(editing.body)); setAt(null)
    requestAnimationFrame(() => { focusBox(); box.current?.setSelectionRange(9999, 9999) })
    return () => setText(draft.current)
  }, [editing?.id])

  const patch = (key: number, p: Partial<Item>) => setItems(all => all.map(i => (i.key === key ? { ...i, ...p } : i)))
  const remove = (key: number) => setItems(all => all.filter(i => { if (i.key === key) free(i); return i.key !== key }))
  async function add(files: File[], explicit?: boolean) {
    if (files.length + live.current.length > 10) toast('You can share up to 10 files at once.')
    await Promise.all(files.slice(0, 10 - live.current.length).map(async f => {
      // They stay in the order they were chosen in, whichever is ready first.
      const key = ++keys
      try {
        const r = await prepare(f).then(r => asPng(r, max))
        if (r.blob.size > max) { URL.revokeObjectURL(r.preview); throw new Error(`“${f.name}” is too big. The limit is ${Math.floor(max / 1048576)} MB.`) }
        if (r.video && !r.preview) toast(`Your browser can’t play “${f.name}”. You can still share it, and others can download it.`)
        const stop = new AbortController()
        setItems(all => [...all, { key, preview: r.preview, video: r.video, part: 0, explicit, stop }].sort((x, y) => x.key - y.key))
        try {
          const send = (b: Blob, w: number, h: number, part?: (n: number) => void, name?: string) => upload<{ id: string }>('POST', `/${room ? 'rooms' : 'conversations'}/${chatId}/files?w=${w}&h=${h}${naming(name)}`, b, part, stop.signal)
          const { id } = await send(r.blob, r.w, r.h, part => patch(key, { part }), f.name), small = r.video ? null : await smallCopy(r)
          // Without one, the picture itself is shown.
          const thumb = small && await send(small.blob, small.w, small.h).then(f => f.id, () => undefined)
          patch(key, { part: 1, out: { file: id, ...(thumb && { thumb }) } })
        } catch (e) { if (!stop.signal.aborted) { remove(key); throw e } }
      } catch (e) { toast(errorText(e)) }
    }))
  }
  /** A picture its website didn't hand out a copy of when it came into the gallery. It's shown from there, unless a copy works now. */
  async function fromAway(p: Pic) {
    if (live.current.length > 9) return toast('You can share up to 10 at once.')
    const item: Item = { key: ++keys, preview: p.src, video: false, part: 0, explicit: p.explicit, stop: new AbortController() }
    // An artwork is worth more than its picture.
    const art = p.art && starOf(p)
    if (art && fromSite(art)) return setItems(all => [...all, { ...item, preview: imageUrl(art.thumb, true), part: 1, explicit: art.explicit, out: { art } }])
    setItems(all => [...all, item])
    try {
      const r = await fetchSource({ urls: [p.src], title: p.title })
      if (item.stop.signal.aborted) return
      if ('src' in r) return patch(item.key, { part: 1, out: { away: { src: r.src, w: r.w, h: r.h, title: p.title ?? '' } } })
      remove(item.key); if (r.preview) URL.revokeObjectURL(r.preview)
      await add([new File([r.blob], p.title || 'picture', { type: r.blob.type })], p.explicit)
    } catch { if (!item.stop.signal.aborted) { remove(item.key); toast('This picture didn’t load. Its website may have removed it.') } }
  }
  useImperativeHandle(ref, () => ({
    focus: focusBox,
    drop(data) {
      focusBox()
      const arts = artsIn(data)
      if (arts.length) {
        if (arts.length + live.current.length > 10) toast('You can share up to 10 at once.')
        return setItems(all => [...all, ...arts.map((a): Item => ({ key: ++keys, preview: imageUrl(a.thumb, true), video: false, part: 1, stop: new AbortController(), explicit: a.explicit, out: { art: a } }))].slice(0, 10))
      }
      const pic = data.getData(PIC)
      if (pic) {
        const p = JSON.parse(pic) as Pic
        if (/^https:/.test(p.src)) return void fromAway(p)
        return void picture(p.src).then(b => add([new File([b], p.title || 'picture', { type: b.type })], p.explicit), e => toast(errorText(e)))
      }
      // Dragging a post can bring a picture along. The post is worth more.
      const note = data.getData(NOTE), uri = data.getData('text/uri-list')
      const x = postIn(note || uri || data.getData('text/plain'))
      if (x && !room) return setItems(all => (all.some(i => i.post?.id === x.id) ? all : [...all, { key: ++keys, preview: '', video: false, part: 1, stop: new AbortController(), post: x }].slice(0, 10)))
      if (!note && data.files.length) return void add([...data.files])
      const link = note || uri || data.getData('text/plain')
      if (link) setText(t => (t ? `${t} ${link}` : link).slice(0, most))
    },
  }))

  /** Who or which emote could be meant at the cursor. */
  const [at, setAt] = useState<ReturnType<typeof typing>>(null), [active, setActive] = useState(0)
  const names: Choice[] = !at ? [] : at.emote ? findEmotes(at.q, 6).map(emote => ({ emote })) : room ? [] : [...(everyone && people.length > 0 && EVERYONE.startsWith(at.q) ? [{ everyone: people.length }] : []), ...matching(people, at.q).map(user => ({ user }))]
  const look = () => { const el = box.current!, t = el.selectionStart === el.selectionEnd ? typing(el.value, el.selectionStart) : null; if (t?.at !== at?.at || t?.q !== at?.q) { setAt(t); setActive(0) } }
  function mention(c: Choice) {
    const word = 'user' in c ? `@${c.user.username}` : 'everyone' in c ? `@${EVERYONE}` : `:${c.emote.code}:`
    const el = box.current!, start = at!.at, end = el.selectionStart, next = start + word.length + 1
    // At once, so the next key lands behind it.
    flushSync(() => { setText(t => `${t.slice(0, start)}${word} ${t.slice(end).replace(/^ /, '')}`.slice(0, most)); setAt(null) })
    el.setSelectionRange(next, next)
  }
  const waiting = items.some(i => !i.out && !i.post)
  const ready = !waiting && !sending && (!!text.trim() || (editing ? !!editing.attachment : items.length > 0))
  async function send() {
    if (!ready) return
    if (editing) {
      setSending(true)
      try { await editMessage(editing, encode(text.trim())); onEdit(null); focusBox() } catch (e) { toast(errorText(e)) } finally { setSending(false) }
      return
    }
    const typedText = text.trim(), body = encode(typedText), all = items, to = reply
    onReply(null); setText(''); setAt(null); setSending(true); focusBox(); onSent()
    let said = false
    try {
      // Pictures and videos share one message, posts from X get one each. The text goes with the first.
      if (!all.length) await post(chatId, body, undefined, to?.id)
      const outs = all.filter(i => i.out).map(i => ('file' in i.out! || 'away' in i.out! ? { ...i.out, explicit: !!i.explicit } : i.out!))
      if (outs.length) { await post(chatId, body, outs.length > 1 ? { stack: outs } : outs[0], to?.id); said = true; for (const i of all) if (i.out) remove(i.key) }
      for (const i of all) {
        if (i.post) {
          const { url } = i.post, fits = !said && !!body && body.length + url.length < 2000
          if (!said && body && !fits) { await post(chatId, body, undefined, to?.id); said = true }
          await post(chatId, fits ? `${body}\n${url}` : url, undefined, said ? undefined : to?.id); said = true; remove(i.key)
          continue
        }
      }
    } catch (e) { if (!said) { setText(t => t || typedText); onReply(to) } toast(errorText(e)) } finally { setSending(false) }
  }
  function sendGif(g: Gif, q: string) {
    const to = reply
    onReply(null); setGifs(false); focusBox(); onSent()
    const { id, title, src, thumb, w, h } = g
    post(chatId, '', { gif: { id, title, src, thumb, w, h } }, to?.id).then(() => gifSent(g, q), e => { onReply(to); toast(errorText(e)) })
  }
  function sendSticker(id: string) {
    const to = reply
    onReply(null); setGifs(false); focusBox(); onSent()
    post(chatId, '', { sticker: id }, to?.id).catch(e => { onReply(to); toast(errorText(e)) })
  }
  /** Everything behind the plus. Tours need a shared board, and room to move on it. */
  function plus(by: Element) {
    const all = Object.values(desks.use.getState().all), now = all.find(d => d.id === deskId(useBoard.getState().board)), tour = (d: number) => startTour(chatId, d).then(onSent, e => toast(errorText(e)))
    openMenu(by, [{ label: 'Image or video', icon: Image, run: () => file.current!.click() }, { label: 'Sticker', icon: Sticker, run: () => { setPoll(false); setGifs('stickers') } }, { label: 'Poll', icon: BarChart3, run: () => { setGifs(false); setPoll(true) } }],
      isStacked() || !all.length ? [] : [{ label: now ? `Give a tour of ${now.name}` : 'Give a tour of a board', icon: Footprints, ...(now ? { run: () => tour(now.id) } : { more: all.map(d => ({ label: d.name, icon: Footprints, run: () => tour(d.id) })) }) }])
  }
  function insert(picked: string) {
    const e = typed(picked)
    const el = box.current!, at = el.selectionStart + e.length
    flushSync(() => setText(t => (t.slice(0, el.selectionStart) + e + t.slice(el.selectionEnd)).slice(0, most)))
    el.setSelectionRange(at, at)
  }

  return (
    <div className="compose">
      <AnimatePresence>{gifs && <GifPicker key={String(gifs)} first={gifs === true ? undefined : gifs} onPick={sendGif} onSticker={sendSticker} onClose={() => { setGifs(false); focusBox() }} />}</AnimatePresence>
      {poll && <PollForm onClose={() => { setPoll(false); focusBox() }} onSend={p => {
        setPoll(false); focusBox(); onSent()
        const to = reply
        onReply(null); post(chatId, '', { poll: p }, to?.id).catch(e => { onReply(to); toast(errorText(e)) })
      }} />}
      {editing && <div className="replying"><Pencil size={15} /><span><b>Editing your message</b></span><IconButton label="Stop editing" onClick={() => { onEdit(null); focusBox() }}><X size={15} /></IconButton></div>}
      {reply && !editing && <div className="replying"><Reply size={15} /><span><b>Replying to {replyName}</b> {gist(reply)}</span><IconButton label="Don’t reply" onClick={() => { onReply(null); focusBox() }}><X size={15} /></IconButton></div>}
      {emoji && <EmojiPicker at={emoji} onPick={insert} onClose={() => setEmoji(null)} />}
      {names.length > 0 && <Mentions list={names} active={Math.min(active, names.length - 1)} onPick={mention} onPoint={setActive} />}
      {items.length > 0 && !editing && <ul className="pending"><AnimatePresence mode="popLayout">{items.map(i => (
        <motion.li key={i.key} layout initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }} transition={spring}>
          {i.post ? <span className="post-chip"><XLogo size={18} /><small>{i.post.handle ? `@${i.post.handle}` : 'Post'}</small></span> : i.video ? i.preview ? <video src={i.preview} muted preload="metadata" /> : <span className="post-chip"><Film size={18} /><small>Video</small></span> : <img src={i.preview} alt="" draggable={false} referrerPolicy="no-referrer" />}
          {!i.out && !i.post && <progress value={i.part} aria-label="Uploading" />}
          {/* Danbooru says so itself. For your own files, you do. */}
          {i.post ? null : i.out && 'art' in i.out ? i.explicit && <span className="mark on" title="Explicit. It’s blurred for people who haven’t turned that on"><EyeOff size={13} /></span>
            : <button type="button" className={`mark ${i.explicit ? 'on' : ''}`} aria-pressed={!!i.explicit} aria-label="Mark as explicit" title={i.explicit ? 'Explicit. It’s blurred for people who haven’t turned that on' : 'Mark as explicit, so it’s blurred'} onClick={() => patch(i.key, { explicit: !i.explicit })}><EyeOff size={13} /></button>}
          <button type="button" aria-label="Remove this file" onClick={() => remove(i.key)}><X size={13} /></button>
        </motion.li>))}</AnimatePresence></ul>}
      <form className="composer" onSubmit={e => { e.preventDefault(); void send() }}>
        {room ? <IconButton label="Add a picture or video" onClick={() => file.current!.click()}><Image size={18} /></IconButton>
          : <IconButton label="Add something" disabled={!!editing} onClick={e => plus(e.currentTarget)}><Plus size={19} /></IconButton>}
        <button disabled={!!editing} type="button" className={`gif-btn ${gifs ? 'on' : ''}`} aria-expanded={!!gifs} onClick={() => { setPoll(false); setGifs(!gifs) }}>GIF</button>
        <IconButton label="Add an emoji" aria-expanded={!!emoji} onMouseDown={e => { e.preventDefault(); focusBox() }} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setEmoji(emoji ? null : { x: r.x, y: r.y - 380, by: e.currentTarget }) }}><Smile size={18} /></IconButton>
        <input ref={file} type="file" hidden multiple accept="image/png,image/jpeg,image/gif,image/webp,image/avif,video/*,.mp4,.m4v,.mov,.webm,.mkv,.avi" onChange={e => { void add([...e.target.files!]); e.target.value = ''; focusBox() }} />
        <textarea ref={box} rows={1} value={text} maxLength={most} placeholder={editing ? 'Edit your message' : room ? 'Message the room' : 'Message'} aria-label="Message" aria-controls={names.length ? 'mentions' : undefined} aria-activedescendant={names.length ? `mention-${active}` : undefined}
          onSelect={look} onBlur={() => setAt(null)}
          onChange={e => { setText(e.target.value); look(); if (e.target.value && !room) sendLive({ t: 'typing', conversationId: chatId }) }}
          onPaste={e => { const files = filesIn(e.clipboardData); if (files.length) { e.preventDefault(); void add(files) } }}
          onKeyDown={e => {
            if (names.length && !e.nativeEvent.isComposing) {
              const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
              if (step) { e.preventDefault(); return setActive((active + step + names.length) % names.length) }
              if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') { e.preventDefault(); return mention(names[active] ?? names[0]) }
              if (e.key === 'Escape') { e.stopPropagation(); return setAt(null) }
            }
            if (e.key === 'ArrowUp' && !text && !editing) { e.preventDefault(); return onEditLast() }
            if (e.key === 'Escape' && editing) { e.stopPropagation(); return onEdit(null) }
            if (e.key === 'Escape' && reply) { e.stopPropagation(); onReply(null) } if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send() } }} />
        <button className="send" aria-label="Send" disabled={!ready}><SendHorizontal size={18} /></button>
      </form>
    </div>
  )
}
