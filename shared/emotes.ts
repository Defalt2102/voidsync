/** Emotes of Discord servers. In messages and reactions they're written like on Discord: <:name:id>, or <a:name:id> when animated. */
export interface Emote { id: string; name: string; animated: boolean }
export interface EmoteServer { id: string; name: string; emotes: Emote[] }

const PATTERN = '<(a?):(\\w{2,32}):(\\d{5,25})>'
export const emotePattern = () => new RegExp(PATTERN, 'g')
export const isEmote = (s: string) => new RegExp(`^${PATTERN}$`).test(s)
export const written = (e: Emote) => `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`
export function readEmote(s: string): Emote | null {
  const m = s.match(new RegExp(`^${PATTERN}$`))
  return m && { animated: !!m[1], name: m[2], id: m[3] }
}
/** For places that only show text. */
export const inWords = (s: string) => s.replace(emotePattern(), ':$2:')
