/** Values, colours of the theme, and what blocks are called and start with. */
import { useState } from 'react'
import type { BlockSet, Change } from '../../../shared/suite.ts'
import type { BlockType } from '../../../shared/types.ts'
import { meta, shelves } from '../blocks/meta.ts'
import { Toggle } from '../components/ui.tsx'
import { KNOBS, type Knob } from '../lib/knobs.ts'
import { useSession } from '../state/session.ts'
import { edit, newChange, useSuite } from '../state/suite.ts'
import { Colour, Num } from './fields.tsx'

type Of<K extends Change['kind']> = Extract<Change, { kind: K }>
export function Values() {
  const changes = useSuite(s => s.changes), [q, setQ] = useState(''), own = (k: Knob) => changes.find((c): c is Of<'knob'> => c.kind === 'knob' && c.knob === k.id)
  const set = (k: Knob, to: number | boolean | null) => edit(l => { const was = own(k); return to === null || to === k.value ? l.filter(c => c !== was) : was ? l.map(c => (c === was ? { ...was, to } : c)) : [...l, { id: newChange(), kind: 'knob', knob: k.id, to }] }, k.id)
  const fit = KNOBS.filter(k => `${k.name} ${k.group} ${k.hint ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
  return <>
    <p className="dim">How things behave. If something you want to set isn’t here, write it down under “Changes”.</p>
    <input type="search" placeholder="Search values" aria-label="Search values" value={q} onChange={e => setQ(e.target.value)} />
    {[...new Set(fit.map(k => k.group))].map(g => <section key={g}><h3>{g}</h3>{fit.filter(k => k.group === g).map(k => { const o = own(k), v = o?.to ?? k.value
      return typeof v === 'boolean' ? <Toggle key={k.id} label={k.name} hint={k.hint} on={v} onChange={on => set(k, on)} /> : <Num key={k.id} label={k.name} hint={k.hint} value={v} min={k.min!} max={k.max!} step={k.step} unit={k.unit} own={!!o} onChange={n => set(k, Math.min(k.max!, Math.max(k.min!, n)))} onReset={() => set(k, null)} /> })}</section>)}
    {!fit.length && <p className="dim">Nothing by that name.</p>}
  </>
}

const COLOURS = [['--void', 'Background'], ['--surface', 'Blocks and windows'], ['--raised', 'Inputs and buttons'], ['--line', 'Lines'], ['--ink', 'Text'], ['--dim', 'Quiet text'], ['--ember', 'Live and badges'], ['--bad', 'Errors and removing'], ['--dot', 'Dots on the canvas'], ['--accent-ink', 'Text on the accent colour']] as const
export function Theme() {
  const theme = useSession(s => s.theme), changes = useSuite(s => s.changes), looks = getComputedStyle(document.documentElement)
  const own = (name: string) => changes.find((c): c is Of<'var'> => c.kind === 'var' && c.name === name && c.theme === theme)
  const set = (name: string, to: string | null) => edit(l => { const was = own(name); return to === null ? l.filter(c => c !== was) : was ? l.map(c => (c === was ? { ...was, to } : c)) : [...l, { id: newChange(), kind: 'var', name, theme, to }] }, name + theme)
  return <><p className="dim">The colours everything is made of, for the {theme} theme. Switch themes to change the other one. The accent colour is each person’s own.</p>
    {COLOURS.map(([v, label]) => <div className="ds-plain" key={v}><Colour label={label} value={own(v)?.to ?? looks.getPropertyValue(v).trim()} own={!!own(v)} onChange={to => set(v, to)} /></div>)}</>
}

export function BlockPage() {
  const [type, setType] = useState<BlockType>('danbooru'), changes = useSuite(s => s.changes), mine = changes.find((c): c is Of<'block'> => c.kind === 'block' && c.block === type), m = meta[type], s = mine?.set ?? {}
  const set = (p: Partial<BlockSet>) => edit(l => {
    const next = Object.fromEntries(Object.entries({ ...s, ...p }).filter(([, v]) => v !== undefined && v !== '')) as BlockSet
    return !Object.keys(next).length ? l.filter(c => c !== mine) : mine ? l.map(c => (c === mine ? { ...mine, set: next } : c)) : [...l, { id: newChange(), kind: 'block', block: type, set: next }]
  }, type + Object.keys(p)[0])
  const shelf = shelves.find(x => x.types.includes(type)), plain = Object.entries(m.config).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v)), config = (k: string, v: string | number | boolean) => set({ config: { ...s.config, [k]: v } })
  return <>
    <label className="ds-field"><span>Block</span><select value={type} onChange={e => setType(e.target.value as BlockType)}>{(Object.keys(meta) as BlockType[]).map(t => <option key={t} value={t}>{meta[t].name}</option>)}</select></label>
    <label className="ds-field"><span>Name</span><input maxLength={40} value={s.name ?? m.name} onChange={e => set({ name: e.target.value })} /></label>
    <label className="ds-field"><span>What it’s for</span><input maxLength={90} value={s.blurb ?? m.blurb} onChange={e => set({ blurb: e.target.value })} /></label>
    <Num label="Width of a new one" value={s.w ?? m.w} min={96} max={1440} step={24} unit="px" own={s.w !== undefined} onChange={w => set({ w: Math.round(w) })} onReset={() => set({ w: undefined })} /><Num label="Height of a new one" value={s.h ?? m.h} min={96} max={1200} step={24} unit="px" own={s.h !== undefined} onChange={h => set({ h: Math.round(h) })} onReset={() => set({ h: undefined })} />
    <label className="ds-field"><span>Shelf in the block menu</span><select value={s.shelf ?? shelf?.name ?? ''} onChange={e => set({ shelf: e.target.value })}>{shelves.map(x => <option key={x.name}>{x.name}</option>)}</select></label>
    <Num label="Place on the shelf" value={(s.place ?? shelf?.types.indexOf(type) ?? 0) + 1} min={1} max={12} own={s.place !== undefined} onChange={n => set({ place: Math.max(0, Math.round(n) - 1) })} onReset={() => set({ place: undefined })} />
    <Toggle label="Leave it out of the block menu" on={!!s.hidden} onChange={on => set({ hidden: on || undefined })} />
    {plain.length > 0 && <section><h3>What a new one starts with</h3>{plain.map(([k, v]) => { const now = s.config?.[k] ?? v as string | number | boolean
      return typeof now === 'boolean' ? <Toggle key={k} label={k} on={now} onChange={on => config(k, on)} /> : <label className="ds-field" key={k}><span>{k}</span><input defaultValue={String(now)} onChange={e => { const t = e.target.value.trim(); if (t && (typeof v !== 'number' || Number.isFinite(+t))) config(k, typeof v === 'number' ? +t : t) }} /></label> })}</section>}
  </>
}
