/** A prompt that finishes tags while they're typed, with the lists of the tag completion in Forge. After `<` it offers chants, LoRAs and embeddings. */
import { useId, useRef, useState, type KeyboardEvent } from 'react'
import type { ForgeStock, ForgeWord } from '../../../../shared/types.ts'
import { get } from '../../lib/api.ts'
import { typing } from '../../lib/prompt.ts'
import { nice } from './Shelf.tsx'

interface Hit { key: string; name: string; detail: string; tone: string; text: string }
const GROUPS: Record<number, string> = { 1: 'Artist', 3: 'Series', 4: 'Character', 5: 'Meta' }
const many = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : n ? String(n) : '')

export function Prompt({ label, value, rows, placeholder, at, stock, negative, onChange, onSend }: { label: string; value: string; rows: number; placeholder: string; at: string; stock: ForgeStock | null; negative?: boolean; onChange: (v: string) => void; onSend?: () => void }) {
  const field = useRef<HTMLTextAreaElement>(null), id = useId(), [hits, setHits] = useState<Hit[]>([]), [active, setActive] = useState(0), used = useRef(''), [latest] = useState({ n: 0, timer: 0 })
  const close = () => { latest.n++; clearTimeout(latest.timer); setHits([]) }
  function look() {
    const el = field.current!, now = el.selectionStart === el.selectionEnd ? typing(el.value.slice(0, el.selectionStart)) : null, mine = ++latest.n
    clearTimeout(latest.timer)
    if (!now || !stock || (now.kind === 'tag' && !stock.tags)) return setHits([])
    const show = (all: Hit[], from: string) => { if (mine === latest.n) { used.current = from; setHits(all); setActive(0) } }
    latest.timer = window.setTimeout(async () => {
      if (now.kind === 'tag') {
        const got = await get<{ words: ForgeWord[]; used: string; end: string }>(`${at}/words?kind=tag&q=${encodeURIComponent(now.text)}${negative ? '&negative=1' : ''}`).catch(() => null)
        return show((got?.words ?? []).map(w => ({ key: w.name, name: w.name, detail: [w.detail, GROUPS[w.group], many(w.count)].filter(Boolean).join(', '), tone: `is-${w.group}`, text: w.text + got!.end })), got?.used ?? '')
      }
      const [, only, rest] = now.text.match(/^<(?:(chant|c|lora|l|e):)?(.*)$/s)!, q = rest.trim().toLowerCase(), fits = (n: string) => `${n} ${nice(n)}`.toLowerCase().includes(q), want = (k: string) => !only || only.startsWith(k)
      const chants = stock.chants && want('c') ? await get<{ words: ForgeWord[] }>(`${at}/words?kind=chant&q=${encodeURIComponent(q)}${negative ? '&negative=1' : ''}`).catch(() => null) : null
      show([
        ...(chants?.words ?? []).slice(0, 8).map(w => ({ key: `c${w.name}`, name: w.name, detail: 'Chant', tone: 'is-chant', text: `${w.text}, ` })),
        ...(want('l') ? stock.loras.filter(fits).slice(0, 8).map(n => ({ key: `l${n}`, name: nice(n), detail: 'LoRA', tone: '', text: `<lora:${n}:0.8> ` })) : []),
        ...(want('e') ? stock.embeddings.filter(fits).slice(0, 5).map(n => ({ key: `e${n}`, name: nice(n), detail: 'Embedding', tone: '', text: `${n}, ` })) : []),
      ], now.text)
    }, 90)
  }
  function take(h: Hit) {
    const el = field.current!, to = el.selectionStart, from = Math.max(0, to - used.current.length), text = /^\s*,/.test(el.value.slice(to)) ? h.text.replace(/,?\s*$/, '') : h.text
    close()
    el.focus(); el.setSelectionRange(from, to)
    // Written as if typed, so undo takes it back.
    if (!document.execCommand('insertText', false, text)) { onChange(el.value.slice(0, from) + text + el.value.slice(to)) }
    close()
  }
  function keys(e: KeyboardEvent) {
    if (onSend && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); close(); return onSend() }
    if (!hits.length || e.nativeEvent.isComposing || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') setActive((active + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length)
    else if (e.key === 'Enter' || e.key === 'Tab') take(hits[active])
    else if (e.key === 'Escape') { e.stopPropagation(); close() }
    else return
    e.preventDefault()
  }
  return (
    <div className="field sd-prompt" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) close() }}>
      <label className="label" htmlFor={id}>{label}</label>
      <textarea ref={field} id={id} rows={rows} value={value} maxLength={6000} placeholder={placeholder} autoComplete="off" spellCheck={false} role="combobox" aria-expanded={hits.length > 0} aria-controls={`${id}-hits`} aria-activedescendant={hits.length ? `${id}-${active}` : undefined}
        onChange={e => { onChange(e.target.value); look() }} onKeyDown={keys} onClick={close} />
      {hits.length > 0 && <ul className="sd-hits" id={`${id}-hits`} role="listbox" aria-label="Suggestions">{hits.map((h, i) => (
        <li key={h.key} id={`${id}-${i}`} role="option" aria-selected={i === active}><button type="button" tabIndex={-1} title={h.text} onMouseDown={e => e.preventDefault()} onClick={() => take(h)}><b className={h.tone}>{h.name}</b><small>{h.detail}</small></button></li>))}</ul>}
    </div>
  )
}
