/** Block type → icon and lazily loaded UI. To add a block: a file here, an entry here, an entry in meta.ts. */
import { lazy, type ComponentType } from 'react'
import { Clock, Image, Library, ListChecks, MessagesSquare, MonitorPlay, Newspaper, Palette, Radio, StickyNote, type LucideIcon } from 'lucide-react'
import type { Block, BlockType } from '../../../shared/types.ts'
import { XLogo } from './XLogo.tsx'

export interface BlockProps { block: Block; config: Record<string, any>; setConfig: (c: Record<string, unknown>) => void }
interface Module { View: ComponentType<BlockProps>; Settings: ComponentType<BlockProps> }
const load = (icon: LucideIcon | typeof XLogo, file: () => Promise<Module>) => ({
  icon,
  View: lazy(() => file().then(m => ({ default: m.View }))),
  Settings: lazy(() => file().then(m => ({ default: m.Settings }))),
})
export const registry: Record<BlockType, ReturnType<typeof load>> = {
  danbooru: load(Image, () => import('./danbooru.tsx')),
  pixiv: load(Palette, () => import('./pixiv.tsx')),
  twitter: load(XLogo, () => import('./twitter.tsx')),
  streams: load(Radio, () => import('./streams.tsx')),
  news: load(Newspaper, () => import('./news.tsx')),
  video: load(MonitorPlay, () => import('./video.tsx')),
  chat: load(MessagesSquare, () => import('./chat.tsx')),
  saved: load(Library, () => import('./saved.tsx')),
  note: load(StickyNote, () => import('./note.tsx')),
  checklist: load(ListChecks, () => import('./checklist.tsx')),
  clock: load(Clock, () => import('./clock.tsx')),
}
