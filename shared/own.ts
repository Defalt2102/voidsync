/** What of a block's settings is whose. On a shared board everyone sees the same block, but some of it stays each person's own. */
import type { Block } from './types.ts'

/** Never leaves a person's browser on a shared board: which chat is open, reminders, keys, the addresses of calendars, what a watchroom for oneself plays, and whether explicit pictures show. */
export const OWN = ['pin', 'glass', 'open', 'folder', 'explicit', 'sensitive', 'remind', 'play', 'quiet', 'tab', 'mine', 'key', 'cals', 'film', 'films']
/** Points at something of someone's, such as a checklist, or is how far they are. A template leaves it out. */
const TIED = ['list', 'room', 'id', 'url', 'queue', 'artist', 'seen', 'ratio', 'show', 'run', 'by', 'rev', 'src', 'shades', 'art', 'frame', 'covered']

const without = (config: Block['config'], keys: string[]) => Object.fromEntries(Object.entries(config).filter(([k]) => !keys.includes(k)))
export const common = (b: Block): Block => ({ ...b, config: without(b.config, OWN) })
/** Only the layout and what the blocks are set to. What's written in notes is left out unless asked for. */
export const bare = (b: Block, notes = false): Block => {
  const { board: _, ...rest } = b, config = without(b.config, [...OWN, ...TIED, ...(notes ? [] : ['text'])])
  // The same goes for the chat an arrow is about.
  for (const [k, v] of Object.entries(config)) if (k.startsWith('arrow:') && v && typeof v === 'object') config[k] = without(v as any, ['chat'])
  // Everything in it is about one character.
  if (b.type === 'character') return { ...rest, config: b.config.skin ? { skin: b.config.skin } : {} }
  return { ...rest, config: b.type === 'note' ? { text: '', ...config, ...(notes && { text: String(config.text ?? '').split('\n').filter(l => !/^!\[[^\]]*\]\(pic:/.test(l)).join('\n') }) } : config }
}

/** What a block shows that several people own together, as the kinds in server/users.ts. */
export function jointOf(b: Pick<Block, 'type' | 'config'>): ['list' | 'room' | 'drawing' | 'countdown' | 'game' | 'gallery' | 'tier', number] | null {
  const [kind, id] = ({ checklist: ['list', b.config.list], room: ['room', b.config.room], radio: ['room', b.config.room], draw: ['drawing', b.config.id], countdown: ['countdown', b.config.id], guess: ['game', b.config.id], gallery: ['gallery', b.config.id], frame: ['gallery', b.config.id], note: ['gallery', b.config.id], character: ['gallery', b.config.id], tiers: ['tier', b.config.id] } as Record<string, any>)[b.type] ?? []
  return Number.isInteger(id) && id > 0 ? [kind, id] : null
}

/** Only what's different, so two people can change the same block at once. Null takes something away. */
export interface Change { id: string; top: Record<string, unknown>; config: Record<string, unknown> }
const TOP = ['type', 'x', 'y', 'w', 'h', 'z', 'title', 'accent', 'group'] as const
export function changesOf(before: Block, after: Block): Change | null {
  const differ = (a: Record<string, any>, b: Record<string, any>, keys: Iterable<string>) => {
    const out: Record<string, unknown> = {}
    for (const k of keys) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out[k] = b[k] ?? null
    return out
  }
  const a = common(before).config, b = common(after).config
  const top = differ(before, after, TOP), config = differ(a, b, new Set([...Object.keys(a), ...Object.keys(b)]))
  return Object.keys(top).length || Object.keys(config).length ? { id: after.id, top, config } : null
}
export function withChanges(b: Block, c: Change | null): Block {
  if (!c) return b
  const put = (to: Record<string, any>, from: Record<string, unknown>) => { const out = { ...to }; for (const [k, v] of Object.entries(from)) if (v === null) delete out[k]; else out[k] = v; return out }
  return { ...put(b, c.top), config: put(b.config, c.config) } as Block
}
