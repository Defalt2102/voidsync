/** Emoji, for reactions and for the message box. */
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { inWords, isEmote } from '../../../shared/emotes.ts'
import { findEmotes, useEmotes } from '../state/emotes.ts'
import { withEmotes } from './Emote.tsx'
import { layer, usePopover, type Spot } from '../lib/popover.ts'
import './emoji.css'

type Group = { name: string; items: [emoji: string, words: string][] }
let all: Group[] | null = null
const RECENT = 'voidsync-emoji', FIRST = ['❤️', '😂', '👍', '🔥', '😭', '✨', '👀', '🎉']
const recent = (): string[] => { try { return [...new Set([...JSON.parse(localStorage.getItem(RECENT) ?? '[]') as string[], ...FIRST])].slice(0, 16) } catch { return FIRST } }
export function usedEmoji(e: string) { try { localStorage.setItem(RECENT, JSON.stringify([e, ...recent().filter(x => x !== e)].slice(0, 16))) } catch { /* private mode */ } }

export const EmojiPicker = (p: { at: Spot; onPick: (emoji: string) => void; onClose: () => void }) => createPortal(<Picker {...p} />, layer(p.at.by))

function Picker({ at, onPick, onClose }: { at: Spot; onPick: (emoji: string) => void; onClose: () => void }) {
  const [groups, setGroups] = useState(all)
  const [q, setQ] = useState('')
  const servers = useEmotes(s => s.servers), byToken = useEmotes(s => s.byToken)
  // An emote can disappear from Discord.
  const [used] = useState(recent), last = used.filter(e => !isEmote(e) || byToken.has(e))
  const el = usePopover(at, onClose)
  useEffect(() => { if (!all) void import('../lib/emoji.json').then(m => setGroups(all = m.default as Group[]), () => {}) }, [])
  // On a phone, the keyboard would cover the emoji.
  useEffect(() => { if (matchMedia('(hover: hover)').matches) el.current?.querySelector('input')?.focus({ preventScroll: true }) }, [el])
  const hits = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return null
    // The name itself counts most, then whole words, then parts of words.
    const rank = (w: string) => { const all = w.split(' '); return all[0] === words[0] ? 0 : all.includes(words[0]) ? 1 : 2 }
    return [...findEmotes(q, 40).map((e): [string, string] => [e.token, e.code]), ...(groups ?? []).flatMap(g => g.items).filter(([, w]) => words.every(x => w.includes(x))).sort((a, b) => rank(a[1]) - rank(b[1])).slice(0, 120)]
  }, [q, groups, servers])
  const pick = (e: string) => { usedEmoji(e); onPick(e) }
  const grid = (items: [string, string][]) => <div className="emojis">{items.map(([e, w]) => <button key={e} type="button" title={w.split(' ').slice(0, 5).join(' ')} aria-label={w} onClick={() => pick(e)}>{withEmotes(e)}</button>)}</div>
  return (
    <div ref={el} className="menu emoji-picker" role="dialog" aria-label="Emoji" popover="manual" tabIndex={-1} onClick={e => e.stopPropagation()} onContextMenu={e => e.stopPropagation()}
      onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); onClose() } else if (e.key === 'Enter' && hits?.[0] && (e.target as Element).matches('input')) { e.preventDefault(); pick(hits[0][0]) } }}>
      <input value={q} placeholder="Search emoji" aria-label="Search emoji" maxLength={40} onChange={e => setQ(e.target.value)} />
      <div className="scroll">
        {hits ? hits.length ? grid(hits) : <p className="dim">No emoji for “{q}”.</p> : <>
          {grid(last.map(e => [e, inWords(e)]))}
          {servers.map(s => <section key={s.id} style={{ containIntrinsicHeight: `auto ${30 + Math.ceil(s.emotes.length / 8) * 38}px` }}><h3>{s.name}</h3>{grid(s.emotes.map(e => [e.token, e.code]))}</section>)}
          {groups?.map(g => <section key={g.name} style={{ containIntrinsicHeight: `auto ${30 + Math.ceil(g.items.length / 8) * 38}px` }}><h3>{g.name}</h3>{grid(g.items)}</section>)}</>}
      </div>
    </div>
  )
}
