/** LoRAs in a prompt, written the way Forge reads them: <lora:name:0.8>. */
export interface Lora { name: string; weight: number }
const LORA = /<lora:([^:<>]+)(?::(-?[\d.]+))?[^<>]*>/g
export const lorasIn = (prompt: string): Lora[] => [...prompt.matchAll(LORA)].map(m => ({ name: m[1], weight: Number(m[2] ?? 1) || 0 }))
/** Null takes it out. */
export function withLora(prompt: string, name: string, weight: number | null): string {
  const tag = weight === null ? '' : `<lora:${name}:${Math.round(weight * 100) / 100}>`
  let had = false
  const out = prompt.replace(LORA, (all, n: string) => { if (n !== name) return all; const first = !had; had = true; return first ? tag : '' })
  return tidy(had || weight === null ? out : `${out.trimEnd()}${out.trim() ? ', ' : ''}${tag}`)
}
/** Adds words at the end, or takes them out again. */
export function toggleWord(prompt: string, word: string): string {
  const parts = prompt.split(',').map(p => p.trim())
  return parts.includes(word) ? tidy(parts.filter(p => p !== word).join(', ')) : `${prompt.trimEnd().replace(/,$/, '')}${prompt.trim() ? ', ' : ''}${word}`
}
/** The same for a longer text that may have commas of its own. */
export const toggleText = (prompt: string, text: string) => (prompt.includes(text) ? tidy(prompt.replace(text, '')) : `${prompt.trimEnd().replace(/,$/, '')}${prompt.trim() ? ', ' : ''}${text}`)
/** What's being typed at the end of `before`: a tag since the last comma or bracket, or something after `<`. Null while there's nothing to finish. */
export function typing(before: string): { kind: 'tag' | 'more'; text: string } | null {
  const open = before.match(/<([^<>,\n]*)$/)
  if (open) return { kind: 'more', text: open[0] }
  const text = before.match(/(?:\\[()[\]]|[^,\n|()[\]{}<>:])*$/)![0].trimStart()
  // After a colon it's a weight.
  return text.trim().length < 2 || /:[^,\n|()[\]{}<>]*$/.test(before) && /^[\d.]+$/.test(text) ? null : { kind: 'tag', text }
}
const tidy = (s: string) => s.replace(/,(\s*,)+/g, ',').replace(/^[\s,]+|[\s,]+$/g, '')

export const SHAPES = [['Portrait', 832, 1216], ['Square', 1024, 1024], ['Landscape', 1216, 832], ['Tall', 768, 1344], ['Wide', 1344, 768]] as const
