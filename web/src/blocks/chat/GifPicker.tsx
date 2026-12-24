import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Star, X } from 'lucide-react'
import type { Gif } from '../../../../shared/types.ts'
import { IconButton, spring } from '../../components/ui.tsx'
import { errorText } from '../../lib/api.ts'
import { findGifs } from '../../lib/klipy.ts'
import { toggleGif, useGifs } from '../../state/gifs.ts'
import { useSession } from '../../state/session.ts'
import { StickerTab } from './Stickers.tsx'

export function FavoriteGif({ gif }: { gif: Gif }) {
  const on = useGifs(s => s.favorites.some(g => g.id === gif.id))
  return <button type="button" className={`fav ${on ? 'on' : ''}`} aria-pressed={on} aria-label={on ? 'Remove from favourites' : 'Add to favourites'} title={on ? 'Remove from favourites' : 'Add to favourites'} onClick={() => void toggleGif(gif)}><Star size={15} fill={on ? 'currentColor' : 'none'} /></button>
}

export type Tab = 'search' | 'favorites' | 'stickers'
export function GifPicker({ onPick, onSticker, onClose, first }: { onPick: (g: Gif, q: string) => void; onSticker: (id: string) => void; onClose: () => void; first?: Tab }) {
  const features = useSession(s => s.features), favorites = useGifs(s => s.favorites)
  const can = !!features.klipyKey || features.demo
  const [tab, setTab] = useState<Tab>(first ?? (can ? 'search' : 'favorites'))
  const [text, setText] = useState(''), [q, setQ] = useState('')
  const [found, setFound] = useState<{ items: Gif[]; page: number; more: boolean; error?: string }>({ items: [], page: 0, more: true })
  const busy = useRef<AbortController | null>(null)

  async function more(from: typeof found, query: string) {
    busy.current?.abort()
    const mine = (busy.current = new AbortController())
    try {
      const next = await findGifs(query, from.page + 1, mine.signal)
      if (mine.signal.aborted) return
      const seen = new Set(from.items.map(g => g.id))
      setFound({ items: [...from.items, ...next.items.filter(g => !seen.has(g.id))], page: from.page + 1, more: next.more })
    } catch (e) { if (!mine.signal.aborted) setFound({ ...from, more: false, error: errorText(e) }) } finally { if (busy.current === mine) busy.current = null }
  }
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 250); return () => clearTimeout(t) }, [text])
  useEffect(() => {
    if (can) void more({ items: [], page: 0, more: true }, q)
    return () => { busy.current?.abort(); busy.current = null }
  }, [q, can])

  const items = tab === 'search' ? found.items : favorites
  // Two columns, filled in KLIPY's order.
  const cols: Gif[][] = [[], []], heights = [0, 0]
  for (const g of items) { const c = heights[0] <= heights[1] ? 0 : 1; cols[c].push(g); heights[c] += g.h / g.w }
  return (
    <motion.div className="gifs" role="dialog" aria-label="GIFs and stickers" initial={{ opacity: 0, y: 24, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 16, scale: 0.96 }} transition={spring}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'search'} onClick={() => setTab('search')}>GIFs</button>
        <button type="button" role="tab" aria-selected={tab === 'favorites'} onClick={() => setTab('favorites')}>Favourites</button>
        <button type="button" role="tab" aria-selected={tab === 'stickers'} onClick={() => setTab('stickers')}>Stickers</button>
        <IconButton label="Close" onClick={onClose}><X size={17} /></IconButton>
      </div>
      {tab === 'search' && can && <input autoFocus value={text} onChange={e => setText(e.target.value)} placeholder="Search KLIPY" aria-label="Search KLIPY" maxLength={80} />}
      <div className="scroll" onScroll={e => { const el = e.currentTarget; if (tab === 'search' && found.more && !busy.current && el.scrollHeight - el.scrollTop - el.clientHeight < 300) void more(found, q) }}>
        {tab === 'stickers' && <StickerTab onPick={onSticker} />}
        {tab !== 'stickers' && <div className="gif-cols">{cols.map((c, i) => <div key={i}>{c.map(g => (
          <div className="gif" key={g.id} style={{ aspectRatio: `${g.w}/${g.h}` }}>
            <button type="button" aria-label={`Send ${g.title}`} onClick={() => onPick(g, tab === 'search' ? q : '')}><img src={g.thumb} alt="" loading="lazy" draggable={false} /></button><FavoriteGif gif={g} />
          </div>))}</div>)}</div>}
        {tab === 'favorites' && !favorites.length && <p className="dim note">Tap the star on a GIF, here or in a chat, to keep it.</p>}
        {tab === 'search' && (!can ? <p className="dim note">GIF search isn’t set up on this server yet. It needs a free KLIPY key.</p>
          : found.error ? <p className="error note">{found.error}</p> : !found.items.length && !found.more && <p className="dim note">No GIFs for “{q}”.</p>)}
      </div>
      {tab === 'search' && can && <small className="dim powered">Powered by KLIPY</small>}
    </motion.div>
  )
}
