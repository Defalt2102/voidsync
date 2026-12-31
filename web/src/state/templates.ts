/** Board templates: your own, and those of others by their code. The ready ones are in lib/ready.ts. */
import { create } from 'zustand'
import { bare } from '../../../shared/own.ts'
import type { Template } from '../../../shared/types.ts'
import { api, get } from '../lib/api.ts'
import { retied } from '../lib/arrows.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { meta } from '../blocks/meta.ts'
import { addBoard, fit, insert, isStacked, newId, renameBoard, useBoard } from './board.ts'
import { useSession } from './session.ts'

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
