/** Which collections are connected to a Discord Bot Connection block. The arrow carries the folder it was drawn from. */
import type { Block } from './types.ts'

/** A folder's id, a shared one's with an a before it, everything, or what's in no folder. */
export type FolderRef = number | 'all' | 'none' | `a${number}`
export const toFolder = (v: unknown): FolderRef | undefined => (v === 'all' || v === 'none' || (typeof v === 'string' && /^a\d{1,15}$/.test(v)) || (Number.isSafeInteger(v) && (v as number) > 0) ? (v as FolderRef) : undefined)
export const boardOfBlock = (b: Block) => b.board ?? 'main'
/** Arrows only show, and count, while both blocks are on the same board. */
export function linksTo(bot: string, blocks: Block[]) {
  const it = blocks.find(b => b.id === bot && b.type === 'bot')
  return it ? blocks.filter(b => b.type === 'saved' && boardOfBlock(b) === boardOfBlock(it)).flatMap(b => Object.entries(b.config).flatMap(([k, v]) =>
    (k.startsWith('arrow:') && v?.to === bot ? [{ from: b.id, arrow: k.slice(6), folder: toFolder(v.folder) ?? null }] : []))) : []
}
