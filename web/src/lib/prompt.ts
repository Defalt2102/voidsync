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
const tidy = (s: string) => s.replace(/,(\s*,)+/g, ',').replace(/^[\s,]+|[\s,]+$/g, '')

export const SHAPES = [['Portrait', 832, 1216], ['Square', 1024, 1024], ['Landscape', 1216, 832], ['Tall', 768, 1344], ['Wide', 1344, 768]] as const
