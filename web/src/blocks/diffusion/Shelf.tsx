/** Picking models, LoRAs, styles and so on for a Stable Diffusion block. */
import { useState } from 'react'
import { Check, ChevronLeft } from 'lucide-react'
import type { ForgeSet, ForgeStock } from '../../../../shared/types.ts'
import { Segmented } from '../../components/ui.tsx'
import { lorasIn, toggleWord, withLora } from '../../lib/prompt.ts'

export type Kind = 'model' | 'module' | 'lora' | 'style' | 'embedding'
const TITLES: Record<Kind, [string, string]> = { model: ['Models', 'models'], module: ['VAE and text encoders', 'VAEs or text encoders'], lora: ['LoRAs', 'LoRAs'], style: ['Styles', 'saved styles'], embedding: ['Embeddings', 'embeddings'] }
export const nice = (s: string) => s.split(/[\\/]/).at(-1)!.replace(/_/g, ' ')
const SHOWN = 120

/** The picture someone put next to a model or LoRA, or its first letter. */
export function Cover({ at, kind, name }: { at: string; kind: 'model' | 'lora'; name: string }) {
  const [gone, setGone] = useState('')
  return <span className="sd-face" aria-hidden>{name && gone !== name ? <img loading="lazy" src={`/api${at}/cover/${kind}/${encodeURIComponent(name)}`} alt="" draggable={false} onError={() => setGone(name)} /> : nice(name)[0]?.toUpperCase() ?? '?'}</span>
}

export function Shelf({ kind, set, stock, trouble, at, put, onClose }: { kind: Kind; set: ForgeSet; stock: ForgeStock | null; trouble: string | null; at: string; put: (now: Partial<ForgeSet>) => void; onClose: () => void }) {
  const [q, setQ] = useState(''), [into, setInto] = useState<'prompt' | 'negative'>('negative')
  const all: { name: string; detail?: string }[] = !stock ? [] : kind === 'model' ? stock.models.map(name => ({ name })) : kind === 'module' ? stock.modules.map(name => ({ name })) : kind === 'lora' ? stock.loras.map(name => ({ name })) : kind === 'style' ? stock.styles.map(s => ({ name: s.name, detail: [s.prompt, s.negative && `Without ${s.negative}`].filter(Boolean).join('. ') })) : stock.embeddings.map(name => ({ name }))
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), hits = all.filter(x => { const t = `${x.name} ${nice(x.name)}`.toLowerCase(); return words.every(w => t.includes(w)) }), loras = lorasIn(set.prompt).map(l => l.name)
  const on = (n: string) => (kind === 'model' ? n === (set.model || stock?.model) : kind === 'module' ? !!set.modules?.includes(n) : kind === 'lora' ? loras.includes(n) : kind === 'style' ? set.styles.includes(n) : set[into].split(',').some(w => w.trim() === n))
  function pick(n: string) {
    if (kind === 'model') { put({ model: n }); return onClose() }
    if (kind === 'module') return put({ modules: on(n) ? set.modules!.filter(x => x !== n) : [...set.modules ?? [], n].slice(-6) })
    if (kind === 'lora') return put({ prompt: withLora(set.prompt, n, on(n) ? null : 0.8) })
    if (kind === 'style') return put({ styles: on(n) ? set.styles.filter(x => x !== n) : [...set.styles, n].slice(-20) })
    put({ [into]: toggleWord(set[into], n) })
  }
  const faces = kind === 'model' || kind === 'lora'
  return (
    <div className="sd-shelf" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <header><button type="button" className="btn" onClick={onClose}><ChevronLeft size={16} />Done</button><b>{TITLES[kind][0]}</b></header>
      <input autoFocus value={q} aria-label="Search" placeholder={`Search ${TITLES[kind][1]}`} onChange={e => setQ(e.target.value)} />
      {kind === 'embedding' && <Segmented label="Where it goes" value={into} onChange={setInto} options={[['negative', 'Negative'], ['prompt', 'Prompt']]} />}
      {kind === 'module' && <button type="button" className="sd-pick" aria-pressed={!set.modules} onClick={() => put({ modules: null })}><span><b>As set in Forge</b></span>{!set.modules && <Check size={16} />}</button>}
      {!all.length && <p className={trouble ? 'error' : 'dim'}>{trouble ?? (stock ? `Forge has no ${TITLES[kind][1]}.` : 'Asking Forge…')}</p>}
      {all.length > 0 && !hits.length && <p className="dim">Nothing is called that.</p>}
      <div className={faces ? 'sd-faces' : 'sd-picks'}>{hits.slice(0, SHOWN).map(x => (
        <button key={x.name} type="button" className="sd-pick" aria-pressed={on(x.name)} title={x.name} onClick={() => pick(x.name)}>{faces && <Cover at={at} kind={kind as 'model' | 'lora'} name={x.name} />}<span><b>{nice(x.name)}</b>{x.detail && <small>{x.detail}</small>}</span>{on(x.name) && <Check size={16} />}</button>))}</div>
      {hits.length > SHOWN && <p className="dim">{hits.length - SHOWN} more. Search to find them.</p>}
    </div>
  )
}
