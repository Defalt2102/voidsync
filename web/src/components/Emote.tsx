import { useState, type ReactNode } from 'react'
import { emotePattern, readEmote, type Emote as E } from '../../../shared/emotes.ts'

export function Emote({ e }: { e: E }) {
  const [gone, setGone] = useState(false), name = `:${e.name}:`
  if (gone) return <span className="lost">{name}</span>
  return <img className="emote" src={`https://cdn.discordapp.com/emojis/${e.id}.${e.animated ? 'gif' : 'webp'}?size=96`} alt={name} title={name} loading="lazy" decoding="async" draggable={false} referrerPolicy="no-referrer" onError={() => setGone(true)} />
}
/** Text with its emotes as pictures. */
export function withEmotes(s: string): ReactNode {
  if (!s.includes('<')) return s
  const out: ReactNode[] = []
  let at = 0
  for (const m of s.matchAll(emotePattern())) { out.push(s.slice(at, m.index), <Emote key={m.index} e={readEmote(m[0])!} />); at = m.index + m[0].length }
  return at ? [...out, s.slice(at)] : s
}
