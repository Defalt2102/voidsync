/** What arrows do in the browser of whoever clicks: tags, artists and shows go on to connected blocks. What there is: shared/wires.ts. The rest happens in server/wires.ts. */
import type { Art, Block, TagSite as Source } from '../../../shared/types.ts'
import { doing } from '../../../shared/wires.ts'
import { arrowsFrom } from '../lib/arrows.ts'
import { errorText } from '../lib/api.ts'
import { calm, nodeOf } from '../lib/motions.ts'
import { tagOfShow, translate } from '../lib/tagnames.ts'
import { tagShown, updateConfig, useBoard } from './board.ts'
import { deskId } from './desks.ts'
import { recent, titleOf, useSocial } from './social.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

/** The blocks this one is connected to for that. Where it works both ways, the tips of the arrow say which. */
function onward(id: string, what: string): Block[] {
  const { blocks } = useBoard.getState(), out = new Map<string, Block>()
  for (const b of Object.values(blocks)) for (const a of arrowsFrom(b)) {
    const to = blocks[a.to]
    if (doing(b, a, to)?.id !== what || b.config.pin || to.config.pin) continue
    const mutual = doing(to, { ...a, to: b.id }, b)?.id === what
    if (b.id === id && !(mutual && a.ends === 'start')) out.set(to.id, to)
    if (to.id === id && mutual && (a.ends === 'start' || a.ends === 'both')) out.set(b.id, b)
  }
  return [...out.values()]
}
export const useWired = (id: string, what: string) => useBoard(s => !!s.blocks && onward(id, what).length > 0)

const SITES = { danbooru: 'Danbooru', gelbooru: 'Gelbooru', pixiv: 'Pixiv' }
/** The latest wins, however long the others take to look up. */
const turns = new Map<string, number>()
/** Shows it in each of them, and lets them light up. `find` says what to look for there. */
async function send(to: Block[], what: string, find: (site: Source) => Promise<{ key: string; name: string; tag?: true } | null>) {
  await Promise.all(to.map(async b => {
    const mine = (turns.get(b.id) ?? 0) + 1, site = b.type as Source
    turns.set(b.id, mine)
    try {
      const it = await find(site)
      if (turns.get(b.id) !== mine) return
      if (!it) return toast(`${SITES[site]} has no tag for “${what}”.`)
      const now = useBoard.getState().blocks[b.id]
      if (!now || (now.config.artist?.key === it.key && !now.config.artist.tag === !it.tag)) return
      updateConfig(b.id, { artist: it })
      if (!calm()) nodeOf(b.id)?.querySelector('.shell')?.animate({ boxShadow: ['0 0 0 3px var(--accent), 0 0 40px -6px var(--accent)', '0 0 0 3px transparent, 0 0 40px -6px transparent'] }, { duration: 1100, easing: 'ease-out' })
    } catch (e) { if (turns.get(b.id) === mine) toast(errorText(e)) }
  }))
}
const named = (key: string, site: Source) => ({ key, name: site === 'pixiv' ? key : key.replace(/_/g, ' ') })

export const tagGoesOn = (from: Block, tag: string) => send(onward(from.id, 'tags'), tag.replace(/_/g, ' '), async site => { const key = await translate(tag, from.type as Source, site); return key && { ...named(key, site), tag: true as const } || null })
tagShown.then = (b, tag) => void tagGoesOn(b, tag)

/** `asked`: someone pressed the button, rather than the block drawing by itself. */
export function artistGoesOn(from: string, art: Art, asked: boolean) {
  const b = useBoard.getState().blocks[from]
  // By itself only for whoever is here, or two windows would take turns.
  if (!b || !art.artistKey || (!asked && (deskId(b.board) || !document.hasFocus()))) return
  // Artists have the same tag on Danbooru and Gelbooru. Pixiv knows them by a number of its own.
  const fits = onward(from, 'artist').filter(t => (t.type === 'pixiv') === (art.source === 'pixiv'))
  void send(fits, art.artist, async site => ({ key: art.artistKey, name: site === 'pixiv' ? art.artist : art.artistKey.replace(/_/g, ' ') }))
}
export const showGoesOn = (from: string, show: { title: string; names?: string[] }) =>
  send(onward(from, 'show'), show.title, async site => { const key = await tagOfShow(show.names?.length ? show.names : [show.title], site); return key ? { ...named(key, site), tag: true as const } : null })

/** The conversation a new arrow is about: the one that's open in the block, or the latest. */
export function chatFor(a: Block, b: Block): number | undefined {
  const chat = a.type === 'chat' ? a : b, { conversations } = useSocial.getState()
  return (conversations.find(c => c.id === chat.config.open) ?? recent(conversations)[0])?.id
}
/** To choose from. */
export function useChats() {
  const list = useSocial(s => s.conversations), me = useSession(s => s.me!.id)
  return recent(list).map(c => ({ id: c.id, name: titleOf(c, me) }))
}
