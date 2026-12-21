/**
 * The right-click menu. Whatever was clicked offers its actions while the event travels up,
 * so a picture in a block shows the picture's actions first and the block's below.
 */
import { create } from 'zustand'
import type { SyntheticEvent } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Copy, ExternalLink, FolderDown, Forward, Images, Link2, Maximize2, Star, StarOff, UserMinus, UserPlus } from 'lucide-react'
import type { Art, FollowSource, Outgoing } from '../../../shared/types.ts'
import { toggleFollow, toggleSave, useLibrary } from '../state/library.ts'
import { useSession } from '../state/session.ts'
import { sendMessage, titleOf, useSocial } from '../state/social.ts'
import { openArt, toast } from '../state/ui.ts'
import { errorText } from './api.ts'
import { useCompanion } from './companion.ts'
import { openInside, openWindow } from './inside.ts'
import { canCopyPictures, copyPicture, copyText, savePicture } from './save.ts'

export interface Item { label: string; icon?: LucideIcon; run?: () => unknown; more?: Item[]; danger?: boolean }
export type Section = (Item | false | undefined | null)[]
export const useMenu = create<{ open: { x: number; y: number; sections: Item[][] } | null }>(() => ({ open: null }))

const offers = new WeakMap<Event, Section[]>()
export function offer(e: SyntheticEvent, ...sections: Section[]) { offers.set(e.nativeEvent, [...(offers.get(e.nativeEvent) ?? []), ...sections]) }

/** Runs an action, and says how it went. */
const doing = (job: () => Promise<unknown>, done?: string) => () => { job().then(() => { if (done) toast(done) }, e => toast(errorText(e))) }
export const copyItem = (label: string, text: string): Item => ({ label, icon: label === 'Copy link' ? Link2 : Copy, run: doing(() => copyText(text), 'Copied.') })
export const windowItem = (url: string): Item => ({ label: 'Open the original in a small window', icon: ExternalLink, run: () => openWindow(url) })

export function shareItem(what: { body?: string; attachment?: Outgoing }): Item | null {
  const { conversations, friends } = useSocial.getState(), me = useSession.getState().me!.id
  // You can only write to people who are still your friends.
  const chats = conversations.filter(c => c.type === 'group' || c.members.some(m => m.id !== me && friends.some(f => f.id === m.id))).slice(0, 9)
  return chats.length ? { label: 'Send to a chat', icon: Forward, more: chats.map(c => ({ label: titleOf(c, me), run: doing(() => sendMessage(c.id, what.body ?? '', what.attachment), `Sent to ${titleOf(c, me)}.`) })) } : null
}
export function followItem(source: FollowSource, value: string, label: string): Item | null {
  if (!value) return null
  const on = useLibrary.getState().follows.some(f => f.source === source && f.value === value)
  return { label: `${on ? 'Unfollow' : 'Follow'} ${label}`, icon: on ? UserMinus : UserPlus, run: () => toggleFollow({ source, value, label }) }
}
export function artItems(art: Art, open?: () => void): Section[] {
  const saved = useLibrary.getState().saved.has(art.key), reachable = !!useCompanion.getState().version || !art.full.startsWith('https:')
  return [
    [open && { label: 'Open with tags', icon: Maximize2, run: open },
      { label: saved ? 'Remove from collection' : 'Save to collection', icon: saved ? StarOff : Star, run: () => toggleSave(art) },
      shareItem({ attachment: { art } }), followItem(art.source, art.artistKey, art.artist)],
    [reachable && { label: 'Download picture', icon: FolderDown, run: doing(() => savePicture(art.full, `${art.title} by ${art.artist}`)) },
      reachable && canCopyPictures() && { label: 'Copy picture', icon: Images, run: doing(() => copyPicture(art.full), 'Picture copied.') },
      copyItem('Copy link', art.url), windowItem(art.url)],
  ]
}
export const openOne = (art: Art) => () => openArt([art], 0)

const editable = 'input:not([type=range]):not([type=file]), textarea, [contenteditable=true]'
/** Text boxes keep the browser's own menu, for spelling and pasting. So does Shift and right-click, anywhere. */
window.addEventListener('contextmenu', e => {
  const at = e.target as Element
  if (e.shiftKey || at.closest?.(editable) || !useSession.getState().me) return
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
