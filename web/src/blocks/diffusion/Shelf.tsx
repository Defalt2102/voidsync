/** Picking models, LoRAs, styles and so on for a Stable Diffusion block. */
import { useEffect, useState } from 'react'
import { Check, ChevronLeft } from 'lucide-react'
import type { ForgeSet, ForgeStock, ForgeWord } from '../../../../shared/types.ts'
import { Segmented } from '../../components/ui.tsx'
import { errorText, get } from '../../lib/api.ts'
import { lorasIn, toggleText, toggleWord, withLora } from '../../lib/prompt.ts'

export type Kind = 'model' | 'module' | 'lora' | 'style' | 'embedding' | 'chant'
const TITLES: Record<Kind, [string, string]> = { model: ['Models', 'models'], module: ['VAE and text encoders', 'VAEs or text encoders'], lora: ['LoRAs', 'LoRAs'], style: ['Styles', 'saved styles'], embedding: ['Embeddings', 'embeddings'], chant: ['Chants', 'chants'] }
export const nice = (s: string) => s.split(/[\\/]/).at(-1)!.replace(/_/g, ' ')
const SHOWN = 120

/** The picture someone put next to a model or LoRA, or its first letter. */
export function Cover({ at, kind, name }: { at: string; kind: 'model' | 'lora'; name: string }) {
  const [gone, setGone] = useState('')
  return <span className="sd-face" aria-hidden>{name && gone !== name ? <img loading="lazy" src={`/api${at}/cover/${kind}/${encodeURIComponent(name)}`} alt="" draggable={false} onError={() => setGone(name)} /> : nice(name)[0]?.toUpperCase() ?? '?'}</span>
}

export function Shelf({ kind, set, stock, trouble, at, put, onClose }: { kind: Kind; set: ForgeSet; stock: ForgeStock | null; trouble: string | null; at: string; put: (now: Partial<ForgeSet>) => void; onClose: () => void }) {
  const [q, setQ] = useState(''), [into, setInto] = useState<'prompt' | 'negative'>(kind === 'chant' ? 'prompt' : 'negative'), [chants, setChants] = useState<{ words: ForgeWord[]; more: number; from: string } | null>(null), [sad, setSad] = useState('')
  // There can be thousands, so the server looks through them.
  useEffect(() => {
    if (kind !== 'chant') return
    let here = true
    const t = setTimeout(() => get<{ words: ForgeWord[]; more: number; from: string }>(`${at}/words?kind=chant&q=${encodeURIComponent(q)}${into === 'negative' ? '&negative=1' : ''}`).then(c => { if (here) { setChants(c); setSad('') } }, e => { if (here) setSad(errorText(e)) }), q ? 160 : 0)
    return () => { here = false; clearTimeout(t) }
  }, [kind, q, at, into])
  const all: { name: string; detail?: string; text?: string }[] = kind === 'chant' ? chants?.words ?? [] : !stock ? [] : kind === 'model' ? stock.models.map(name => ({ name })) : kind === 'module' ? stock.modules.map(name => ({ name })) : kind === 'lora' ? stock.loras.map(name => ({ name })) : kind === 'style' ? stock.styles.map(s => ({ name: s.name, detail: [s.prompt, s.negative && `Without ${s.negative}`].filter(Boolean).join('. ') })) : stock.embeddings.map(name => ({ name }))
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), hits = kind === 'chant' ? all : all.filter(x => { const t = `${x.name} ${nice(x.name)}`.toLowerCase(); return words.every(w => t.includes(w)) }), loras = lorasIn(set.prompt).map(l => l.name)
  const on = (n: string, text?: string) => (text ? set[into].includes(text) : kind === 'model' ? n === (set.model || stock?.model) : kind === 'module' ? !!set.modules?.includes(n) : kind === 'lora' ? loras.includes(n) : kind === 'style' ? set.styles.includes(n) : set[into].split(',').some(w => w.trim() === n))
  function pick(n: string, text?: string) {
    if (text) return put({ [into]: toggleText(set[into], text) })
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
      {(kind === 'embedding' || kind === 'chant') && <Segmented label="Where it goes" value={into} onChange={setInto} options={[['prompt', 'Prompt'], ['negative', 'Negative']]} />}
      {kind === 'module' && <button type="button" className="sd-pick" aria-pressed={!set.modules} onClick={() => put({ modules: null })}><span><b>As set in Forge</b></span>{!set.modules && <Check size={16} />}</button>}
      {!all.length && !(kind === 'chant' && q && chants) && <p className={trouble || sad ? 'error' : 'dim'}>{trouble ?? (sad || (kind === 'chant' ? chants : stock) ? sad || `Forge has no ${TITLES[kind][1]}.` : 'Asking Forge…')}</p>}
      {(kind === 'chant' ? !!q && !!chants && !hits.length : all.length > 0 && !hits.length) && <p className="dim">Nothing is called that.</p>}
      <div className={faces ? 'sd-faces' : 'sd-picks'}>{hits.slice(0, SHOWN).map(x => (
        <button key={x.name} type="button" className="sd-pick" aria-pressed={on(x.name, x.text)} title={x.text ?? x.name} onClick={() => pick(x.name, x.text)}>{faces && <Cover at={at} kind={kind as 'model' | 'lora'} name={x.name} />}<span><b>{nice(x.name)}</b>{x.detail && <small>{x.detail}</small>}</span>{on(x.name, x.text) && <Check size={16} />}</button>))}</div>
      {kind === 'chant' && !!chants?.more && <p className="dim">{chants.more} more. Search to find them.</p>}
      {kind === 'chant' && chants?.from && <p className="dim">From {chants.from}, which is picked in Forge’s settings under Tag Autocomplete.</p>}
      {hits.length > SHOWN && <p className="dim">{hits.length - SHOWN} more. Search to find them.</p>}
    </div>
  )
}
