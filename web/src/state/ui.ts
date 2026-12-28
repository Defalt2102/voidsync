import { knob } from '../lib/knobs.ts'
import { create } from 'zustand'
import { whenStatus } from '../lib/live.ts'
import type { Playable } from '../lib/video.ts'
import type { Art } from '../../../shared/types.ts'

/** What the overlay shows. `url` is where it lives outside. */
export type View = { url: string; /** What it was opened from, to go through. */ among?: View[] } & (
  | { kind: 'article'; title?: string; source?: string; html?: string }
  | { kind: 'video'; video: Playable }
  | { kind: 'tweet'; id: string }
  | { kind: 'image'; src: string; title: string; /** Its artwork's address, if it's a copy of one. */ full?: string })
export interface Toast { id: number; text: string; action?: { label: string; run: () => void }; /** How long it stays, shown as a line that runs out. */ ms?: number }
/** The last three have a page of their own in Application mode, see components/app/Settings.tsx. */
export type Section = 'looks' | 'follows' | 'admin' | 'all' | 'connections' | 'app' | 'notifications' | 'privacy' | 'account'
interface UI {
  online: boolean
  toasts: Toast[]
  panel: 'follows' | 'profile' | 'admin' | 'bell' | null
  /** The page of your profile. `null` is its start, `all` the list of categories. */
  section: Section | null
  voidOpen: boolean
  /** Where on the canvas the next block goes, after a double-click there. */
  spot: { x: number; y: number } | null
  /** A block is being dragged; `over` when it hangs above the void. */
  drag: { over: boolean } | null
  lightbox: { items: Art[]; index: number } | null
  viewer: View | null
  /** The release notes were asked for. */
  notes: boolean
  /** The first steps, see components/Welcome.tsx. */
  welcome: boolean
  /** Ctrl+K. */
  search: boolean
  /** The steps for adding the companion. */
  guide: boolean
  /** What linking Discord is good for, before leaving for it. */
  discord: boolean
  /** What arrows can do: all of it, or first what fits a block. */
  wires: true | string | null
  /** Templates for boards. */
  templates: boolean
  /** The board guests are let in to, while that window is open. */
  guests: string | null
  /** The list of shared boards, bottom left. */
  shared: boolean
  /** On a phone: the chat over the blocks, and which one. */
  chat: { open: number | null } | null
  /** The chat block shows friends and requests next. */
  friends: boolean
  /** Looking for where a picture is from: with one, or `true` to ask for it. */
  source: Promise<Blob> | true | null
  /** The group whose settings are open beside its chat, in Application mode. */
  groupInfo: number | null
  /** The group whose name and picture are being changed. */
  editGroup: number | null
  /** On a phone: the list of boards. */
  places: boolean
}
export const useUI = create<UI>(() => ({ online: true, source: null, groupInfo: null, editGroup: null, toasts: [], panel: null, section: null, voidOpen: false, spot: null, drag: null, lightbox: null, viewer: null, notes: false, wires: null, welcome: false, search: false, guide: false, discord: false, templates: false, guests: null, shared: false, chat: null, friends: false, places: false }))
export const openProfile = (section: Section | null = null) => useUI.setState({ panel: 'profile', section })
whenStatus(online => useUI.setState({ online }))

let n = 0
export const dismiss = (id: number) => useUI.setState(s => ({ toasts: s.toasts.filter(t => t.id !== id) }))
export function toast(text: string, action?: Toast['action'], ms?: number) {
  const id = ++n
  useUI.setState(s => ({ toasts: [...s.toasts.filter(t => t.text !== text), { id, text, action, ms }].slice(-3) }))
  setTimeout(() => dismiss(id), ms ?? knob(action ? 'toast-undo' : 'toast-time'))
}
export const openArt = (items: Art[], index: number) => useUI.setState({ lightbox: { items, index } })
