/** Block type → icon and lazily loaded UI. To add a block: a file here, an entry here, an entry in meta.ts. */
import { lazy, type ComponentType } from 'react'
import { WandSparkles, Activity, Bookmark, Bot, Boxes, Cake, CalendarDays, Dices, Drama, Frame, GalleryThumbnails, Hourglass, Image, Images, Inbox, Library, Lightbulb, ListChecks, ListOrdered, MessagesSquare, Newspaper, Palette, PencilLine, Pin, Pipette, Presentation, Radio, RadioTower, StickyNote, TvMinimalPlay, type LucideIcon, IdCard, ScreenShare, Wallet, Gem, Gamepad, Gift } from 'lucide-react'
import type { Block, BlockType } from '../../../shared/types.ts'
import { part } from '../lib/fresh.ts'
import { XLogo } from './XLogo.tsx'

export interface BlockProps { block: Block; config: Record<string, any>; setConfig: (c: Record<string, unknown>) => void }
interface Module { View: ComponentType<BlockProps>; Settings: ComponentType<BlockProps>; /** Goes into the block's header. */ Head?: ComponentType<BlockProps> }
const load = (icon: LucideIcon | typeof XLogo, file: () => Promise<Module>, head = false) => ({
  icon,
  Head: head ? lazy(() => part(file).then(m => ({ default: m.Head! }))) : undefined,
  View: lazy(() => part(file).then(m => ({ default: m.View }))),
  Settings: lazy(() => part(file).then(m => ({ default: m.Settings }))),
})
/** Everything but groups, which components/Mat.tsx draws. */
export type ViewType = Exclude<BlockType, 'group'>
export const registry: Record<ViewType, ReturnType<typeof load>> & { group: { icon: LucideIcon } } = {
  group: { icon: Boxes },
  danbooru: load(Image, () => import('./danbooru.tsx'), true),
  gelbooru: load(Images, () => import('./gelbooru.tsx'), true),
  pinterest: load(Pin, () => import('./pinterest.tsx')),
  pixiv: load(Palette, () => import('./pixiv.tsx'), true),
  twitter: load(XLogo, () => import('./twitter.tsx')),
  streams: load(Radio, () => import('./streams.tsx')),
  news: load(Newspaper, () => import('./news.tsx')),
  chat: load(MessagesSquare, () => import('./chat.tsx')),
  saved: load(Library, () => import('./saved.tsx')),
  note: load(StickyNote, () => import('./note.tsx')),
  delivery: load(Inbox, () => import('./delivery.tsx'), true),
  finance: load(Wallet, () => import('./finance.tsx'), true),
  steam: load(Gamepad, () => import('./steam.tsx')),
  free: load(Gift, () => import('./free.tsx')),
  gacha: load(Gem, () => import('./gacha.tsx')),
  cal: load(CalendarDays, () => import('./cal.tsx')),
  checklist: load(ListChecks, () => import('./checklist.tsx')),
  room: load(TvMinimalPlay, () => import('./room.tsx')),
  radio: load(RadioTower, () => import('./radio.tsx')),
  draw: load(PencilLine, () => import('./draw.tsx')),
  guess: load(Drama, () => import('./guess.tsx')),
  gallery: load(GalleryThumbnails, () => import('./gallery.tsx')),
  frame: load(Frame, () => import('./frame.tsx'), true),
  countdown: load(Hourglass, () => import('./countdown.tsx')),
  pick: load(Dices, () => import('./pick.tsx')),
  activity: load(Activity, () => import('./activity.tsx')),
  bot: load(Bot, () => import('./bot.tsx')),
  tiers: load(ListOrdered, () => import('./tiers.tsx')),
  slides: load(Presentation, () => import('./slides.tsx')),
  diffusion: load(WandSparkles, () => import('./diffusion.tsx')),
  palette: load(Pipette, () => import('./palette.tsx')),
  watchlist: load(Bookmark, () => import('./watchlist.tsx')),
  birthdays: load(Cake, () => import('./birthdays.tsx')),
  suggest: load(Lightbulb, () => import('./suggest.tsx')),
  character: load(IdCard, () => import('./character.tsx')),
  stream: load(ScreenShare, () => import('./stream.tsx')),
}
