/** Board templates: some to start with, your own, and those of others by their code. */
import { create } from 'zustand'
import { bare } from '../../../shared/own.ts'
import type { Block, BlockType, Template } from '../../../shared/types.ts'
import { api, get } from '../lib/api.ts'
import { retied } from '../lib/arrows.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { meta } from '../blocks/meta.ts'
import { addBoard, fit, GRID, insert, isStacked, newId, renameBoard, useBoard } from './board.ts'
import { useSession } from './session.ts'

const at = (type: BlockType, x: number, y: number, w: number, h: number, config: Record<string, unknown> = {}): Block =>
  ({ id: `${type}-${x}-${y}`, type, x: x * GRID, y: y * GRID, w: w * GRID, h: h * GRID, z: 1, config: { ...structuredClone(meta[type].config), ...config } })
export const READY: (Pick<Template, 'name' | 'blocks'> & { about: string })[] = [
  { name: 'A bit of everything', about: 'Art, streams, news and chat', blocks: [at('danbooru', 0, 0, 23, 32), at('streams', 24, 0, 18, 18), at('news', 24, 19, 18, 13), at('pixiv', 43, 0, 19, 20), at('chat', 43, 21, 19, 11)] },
  { name: 'Art wall', about: 'New art, your collection, a surprise', blocks: [at('danbooru', 0, 0, 24, 34), at('pixiv', 25, 0, 24, 34), at('pick', 50, 0, 18, 20), at('saved', 50, 21, 18, 13)] },
  { name: 'Stream day', about: 'Who’s live, what’s next, a big player', blocks: [at('room', 0, 0, 36, 24, { solo: true }), at('streams', 37, 0, 18, 24), at('streams', 56, 0, 17, 24, { mode: 'following', first: 'planned' }), at('twitter', 0, 25, 18, 22), at('news', 19, 25, 17, 22), at('chat', 37, 25, 36, 22)] },
  { name: 'Hangout', about: 'Watch, listen, draw and talk with friends', blocks: [at('room', 0, 0, 34, 24), at('chat', 35, 0, 20, 24), at('radio', 0, 25, 18, 22), at('draw', 19, 25, 36, 22)] },
  { name: 'Anime tracker', about: 'New episodes, what’s airing, headlines', blocks: [at('watchlist', 0, 0, 18, 26), at('watchlist', 19, 0, 24, 26, { first: 'season' }), at('news', 44, 0, 18, 26, { topics: ['Anime'], subs: ['anime'] })] },
]

export const useTemplates = create<{ mine: Template[]; loaded: boolean }>(() => ({ mine: [], loaded: false }))
export const loadTemplates = async () => { useTemplates.setState({ mine: await get<Template[]>('/templates'), loaded: true }) }
const again = () => { if (useTemplates.getState().loaded) void loadTemplates().catch(() => {}) }
onLive(e => { if (e.t === 'templates') again() })
onReconnect(again)
useSession.subscribe((s, p) => { if (!s.me && p.me) useTemplates.setState({ mine: [], loaded: false }) })

/** The blocks of the board that's shown. A pinned chat belongs to all of them. */
export const onBoard = () => Object.values(useBoard.getState().blocks).filter(b => !b.config.pin)
export const saveTemplate = (name: string, notes: boolean) => api<Template>('POST', '/templates', { name, notes, blocks: onBoard().map(b => bare(b, notes)) })
export const keepTemplate = (t: Template) => api('POST', '/templates', { name: t.name, notes: true, blocks: t.blocks })
export const findTemplate = (code: string) => api<Template>('POST', '/templates/find', { code })
/** Fills this board if it's empty, or else a new one. False if there's no room for another. */
export function applyTemplate({ name, blocks }: Pick<Template, 'name' | 'blocks'>) {
  const list = blocks.filter(b => meta[b.type])
  if (onBoard().length) { const id = addBoard(); if (!id) return false; renameBoard(id, name) }
  const ids = new Map(list.map(b => [b.id, newId()]))
  insert(list.map(b => { const { board: _, ...rest } = bare(structuredClone(b), true); return { ...rest, id: ids.get(b.id)!, group: b.group && ids.get(b.group), config: { ...structuredClone(meta[b.type].config), ...retied(rest.config, ids) } } }))
  if (!isStacked()) setTimeout(fit, 60)
  return true
}
