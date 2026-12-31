/**
 * The right-click menu. Whatever was clicked offers its actions while the event travels up,
 * so a picture in a block shows the picture's actions first and the block's below.
 */
import { knob } from './knobs.ts'
import { fromSite, hasTags } from './star.ts'
import { onlyRelayed } from './relay.ts'
import { create } from 'zustand'
import type { SyntheticEvent } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Copy, ExternalLink, Folder, ShieldCheck, FolderDown, FolderHeart, FolderMinus, FolderPlus, Forward, Images, Link2, Maximize2, Wallpaper, Star, StarOff, UserMinus, UserPlus } from 'lucide-react'
import type { Art, FollowSource, Outgoing } from '../../../shared/types.ts'
import { addAllToAlbum, useAlbums } from '../state/albums.ts'
import { PHONE } from '../state/board.ts'
import { freeName, newFolder, putInFolder, toggleFollow, toggleSave, useLibrary } from '../state/library.ts'
import { useSession } from '../state/session.ts'
import { sendMessage, recent, titleOf, useSocial, writable } from '../state/social.ts'
import { openArt, toast } from '../state/ui.ts'
import { errorText } from './api.ts'
import { readable } from './clips.ts'
import { useCompanion } from './companion.ts'
import { complete } from './details.ts'
import { openInside, openWindow } from './inside.ts'
import { wearing } from './background.ts'
import { canCopyPictures, copyPicture, copyText, picture, saveArt } from './save.ts'

export interface Item { label: string; icon?: LucideIcon; run?: () => unknown; more?: Item[]; danger?: boolean }
export type Section = (Item | false | undefined | null)[]
export const useMenu = create<{ open: { x: number; y: number; sections: Item[][] } | null }>(() => ({ open: null }))

const offers = new WeakMap<Event, Section[]>()
export function offer(e: SyntheticEvent, ...sections: Section[]) { offers.set(e.nativeEvent, [...(offers.get(e.nativeEvent) ?? []), ...sections]) }

/** The same menu, at a point. */
export const openMenuAt = (x: number, y: number, items: Item[]) => useMenu.setState({ open: { x, y, sections: [items] } })
/** The same menu, opened by a button. */
export function openMenu(by: Element, ...sections: Section[]) {
  const r = by.getBoundingClientRect(), clean = sections.map(s => s.filter(i => !!i)).filter(s => s.length)
  useMenu.setState({ open: { x: r.x, y: r.bottom + 5, sections: clean } })
}

/** Runs an action, and says how it went. */
const doing = (job: () => Promise<unknown>, done?: string) => () => { job().then(() => { if (done) toast(done) }, e => toast(errorText(e))) }
export const copyItem = (label: string, text: string): Item => ({ label, icon: label === 'Copy link' ? Link2 : Copy, run: doing(() => copyText(text), 'Copied.') })
export const windowItem = (url: string): Item => ({ label: 'Open the original in a small window', icon: ExternalLink, run: () => openWindow(url) })

export function shareItem(what: { body?: string; attachment?: Outgoing }): Item | null {
  const { conversations, friends } = useSocial.getState(), me = useSession.getState().me!.id
  const chats = recent(conversations).filter(c => writable(c, me, friends)).slice(0, knob('recent-chats'))
  return chats.length ? { label: 'Send to a chat', icon: Forward, more: chats.map(c => ({ label: titleOf(c, me), run: doing(() => sendMessage(c.id, what.body ?? '', what.attachment), `Sent to ${titleOf(c, me)}.`) })) } : null
}
export function followItem(source: FollowSource, value: string, label: string): Item | null {
  if (!value) return null
  const on = useLibrary.getState().follows.some(f => f.source === source && f.value === value)
  return { label: `${on ? 'Unfollow' : 'Follow'} ${label}`, icon: on ? UserMinus : UserPlus, run: () => toggleFollow({ source, value, label }) }
}
/** Puts artworks in a folder, or takes them out. `then` runs once one was picked. */
export function folderItem(arts: Art[], then?: () => void): Item {
  const { folders, places } = useLibrary.getState(), all = [...new Set(arts.map(a => places[a.key]))], now = all.length === 1 ? all[0] : undefined, shared = arts.some(fromSite) ? Object.values(useAlbums.getState().albums) : []
  const more: Item[] = [
    ...folders.filter(f => f.id !== now).map((f): Item => ({ label: f.name, icon: f.sfw ? ShieldCheck : Folder, run: () => putInFolder(arts, f.id) })),
    ...shared.map((a): Item => ({ label: a.name, icon: a.sfw ? ShieldCheck : FolderHeart, run: arts.length > 1 || a.sfw ? () => addAllToAlbum(a.id, arts) : doing(() => addAllToAlbum(a.id, arts), `Added to “${a.name}”.`) })),
    { label: 'New folder', icon: FolderPlus, run: doing(async () => { const f = await newFolder(freeName()); await putInFolder(arts, f.id, false); toast(`Put in “${f.name}”. Double-click its name in your collection to rename it.`) }) },
    ...(all.some(f => f) ? [{ label: 'Take out of the folder', icon: FolderMinus, run: () => putInFolder(arts, null) }] : [])]
  return { label: arts.length > 1 ? `Put ${arts.length} in a folder` : now ? 'Move to another folder' : 'Put in a folder', icon: Folder, more: then ? more.map(i => ({ ...i, run: () => { then(); return i.run!() } })) : more }
}
const nameOf = (a: Art) => (a.artist ? `${a.title} by ${a.artist}` : a.title)
export function saveItem(art: Art): Item {
  const saved = useLibrary.getState().saved.has(art.key)
  return { label: saved ? 'Remove from collection' : 'Save to collection', icon: saved ? StarOff : Star, run: () => toggleSave(art) }
}
export function artItems(art: Art, open?: () => void): Section[] {
  const film = !!art.video && readable(art.video), reachable = !!useCompanion.getState().version || !art.full.startsWith('https:') || onlyRelayed(art.full)
  return [
    [open && { label: 'Open with tags', icon: Maximize2, run: open },
      saveItem(art),
      folderItem([art]),
      art.source !== 'own' && shareItem({ attachment: { art } }), hasTags(art) && followItem(art.source, art.artistKey, art.artist)],
    [film && { label: 'Download video', icon: FolderDown, run: doing(() => complete(art).then(a => saveArt(a, a.video!, nameOf(a)))) },
      reachable && !art.video && { label: 'Download picture', icon: FolderDown, run: doing(() => complete(art).then(a => saveArt(a, a.full, nameOf(a)))) },
      reachable && canCopyPictures() && { label: 'Copy picture', icon: Images, run: doing(() => complete(art).then(a => copyPicture(a.full)), 'Picture copied.') },
      reachable && !art.video && !matchMedia(PHONE).matches && { label: 'Use as background', icon: Wallpaper, run: () => wearing(complete(art).then(a => picture(a.full))) },
      !!art.url && copyItem('Copy link', art.url), !!art.url && windowItem(art.url)],
  ]
}
export const openOne = (art: Art) => () => openArt([art], 0)

/** Pictures in a note lie in something that can be written in, but can't be written in themselves. */
const editable = (at: Element) => !!at.closest?.('input:not([type=range]):not([type=file]), textarea') || at.closest?.('[contenteditable]')?.getAttribute('contenteditable') === 'true'
/** Text boxes keep the browser's own menu, for spelling and pasting. So does Shift and right-click, anywhere. */
window.addEventListener('contextmenu', e => {
  const at = e.target as Element
  if (e.shiftKey || editable(at) || !useSession.getState().me) return
  e.preventDefault()
  if (at.closest?.('.menu')) return
  const text = String(getSelection() ?? '').trim(), link = at.closest?.<HTMLAnchorElement>('a[href]')
  const own = offers.get(e) ?? []
  const sections: Section[] = [
    [!!text && copyItem('Copy text', text)],
    // Links that say nothing about themselves still get the basics.
    link && !own.flat().some(i => i && i.label === 'Copy link') ? [{ label: 'Open here', icon: Maximize2, run: () => openInside(link.href) }, shareItem({ body: link.href }), copyItem('Copy link', link.href), windowItem(link.href)] : [],
    ...own,
  ]
  const clean = sections.map(s => s.filter(i => !!i)).filter(s => s.length)
  // The menu key has no position of its own.
  const r = at.getBoundingClientRect?.(), keyed = !e.clientX && !e.clientY && r
  useMenu.setState({ open: clean.length ? { x: keyed ? r.x + 24 : e.clientX, y: keyed ? r.y + 24 : e.clientY, sections: clean } : null })
})
