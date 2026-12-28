/** Picking something on the page and changing how it looks, what it says and what it does. */
import { useEffect, useReducer, useState, type PointerEvent as Press, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Crosshair, Move, RotateCcw } from 'lucide-react'
import { create } from 'zustand'
import { PROPS, type Change, type When, type Where } from '../../../shared/suite.ts'
import { Segmented } from '../components/ui.tsx'
import { edit, newChange, useSuite } from '../state/suite.ts'
import { find } from './apply.ts'
import { Colour, Num, Pick } from './fields.tsx'
import { inBlock, kind, one, sampleOf, wordsOf } from './pick.ts'
import type { Tab } from './Suite.tsx'

/** `picking` is who wants to know what was clicked. */
export const usePick = create<{ el: HTMLElement | null; at: string; picking: ((el: HTMLElement) => void) | null }>(() => ({ el: null, at: '', picking: null }))
const choose = (el: HTMLElement) => usePick.setState({ el, at: kind(el) })

/** Frames what the pointer is on, and swallows the click. */
function Picker({ then }: { then: (el: HTMLElement) => void }) {
  const [on, setOn] = useState<HTMLElement | null>(null)
  useEffect(() => {
    let now: HTMLElement | null = null
    // People mean the button, not the word in it. With Alt, it's exactly what's under the pointer.
    const at = (e: Event) => { const t = e.target; return t instanceof Element && !t.closest('.devsuite') ? (!(e as MouseEvent).altKey && t.closest<HTMLElement>('button, a, [role=tab]')) || t.closest<HTMLElement>(':not(svg, svg *)') : null }, end = () => usePick.setState({ picking: null })
    const move = (e: Event) => { now = at(e); setOn(now) }, stop = (e: Event) => { if (at(e)) { e.preventDefault(); e.stopImmediatePropagation() } }, click = (e: Event) => { const el = at(e); if (!el) return; stop(e); end(); then(el) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); end() } }
    const all = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick', 'contextmenu'] as const
    addEventListener('pointermove', move, true); addEventListener('click', click, true); addEventListener('keydown', key, true); for (const t of all) addEventListener(t, stop, true)
    document.documentElement.classList.add('ds-picking')
    return () => { removeEventListener('pointermove', move, true); removeEventListener('click', click, true); removeEventListener('keydown', key, true); for (const t of all) removeEventListener(t, stop, true); document.documentElement.classList.remove('ds-picking') }
  }, [then])
  return on && <Frame el={on} name={kind(on)} />
}
function Frame({ el, name, children }: { el: HTMLElement; name?: string; children?: ReactNode }) {
  const [, again] = useReducer((n: number) => n + 1, 0)
  // Things move by themselves, so it follows along.
  useEffect(() => { let last = '', f = 0; const look = () => { const r = el.getBoundingClientRect(), now = `${r.x},${r.y},${r.width},${r.height}`; if (now !== last) { last = now; again() } f = requestAnimationFrame(look) }; look(); return () => cancelAnimationFrame(f) }, [el])
  const r = el.getBoundingClientRect()
  return createPortal(<div className="devsuite-frame devsuite" style={{ left: r.x, top: r.y, width: r.width, height: r.height }}>{name && <span className={r.y < 26 ? 'below' : ''}>{name}</span>}{children}</div>, document.querySelector('aside.devsuite') ?? document.body)
}

const SHADOWS: [string, string][] = [['', 'As it was'], ['none', 'None'], ['0 2px 8px #0006', 'Small'], ['0 12px 32px -8px #000a', 'Large'], ['0 0 18px var(--accent)', 'Glow'], ['inset 0 0 0 1px var(--accent)', 'Outline inside']]
const LAYOUT: [string, string, [string, string][]][] = [['flex-direction', 'Direction', [['row', 'Side by side'], ['column', 'Below each other'], ['row-reverse', 'Side by side, reversed'], ['column-reverse', 'Below each other, reversed']]],
  ['justify-content', 'Along it', [['flex-start', 'Start'], ['center', 'Middle'], ['flex-end', 'End'], ['space-between', 'Spread out']]], ['align-items', 'Across it', [['flex-start', 'Start'], ['center', 'Middle'], ['flex-end', 'End'], ['stretch', 'Fill']]], ['flex-wrap', 'Too many', [['nowrap', 'Stay in line'], ['wrap', 'Wrap']]]]
const SIDES = ['top', 'right', 'bottom', 'left'] as const

export function ElementPage({ goto }: { goto: (t: Tab) => void }) {
  const { el, at } = usePick(), pick = () => usePick.setState({ picking: choose })
  return <>
    <button type="button" className="btn primary wide" onClick={pick}><Crosshair size={16} />{el ? 'Pick something else' : 'Pick something'}</button>
    {el && el.isConnected ? <Editor key={at} el={el} at={at} goto={goto} /> : <p className="dim">Click a button, a title, a panel, anything. Then change its size, colours, spacing, text or place, or what happens when it’s clicked. You see it at once, and only you do.</p>}
  </>
}
function Editor({ el, at, goto }: { el: HTMLElement; at: string; goto: (t: Tab) => void }) {
  const [when, setWhen] = useState<When>(''), [where, setWhere] = useState<Where>('both'), [extra, setExtra] = useState('')
  const mine = useSuite(s => s.changes.find(c => c.kind === 'style' && c.at === at && c.when === when && c.where === where)) as Extract<Change, { kind: 'style' }> | undefined, words = wordsOf(el), all = useSuite(s => s.changes)
  const said = all.find(c => c.kind === 'text' && (c.to.trim() === words || c.from === words)) as Extract<Change, { kind: 'text' }> | undefined
  const looks = getComputedStyle(el), scopes = [...new Map([[kind(el), 'Everything of this kind'], ...(inBlock(el) ? [[inBlock(el)!, 'Only in this type of block'] as const] : []), [one(el), 'Only this one']])]
  const set = (p: string, v: string | null) => edit(list => {
    // From the list itself, as two of these can come in a row before it's drawn again.
    const old = list.find((c): c is Extract<Change, { kind: 'style' }> => c.kind === 'style' && c.at === at && c.when === when && c.where === where), next = { ...old?.set }
    if (v === null || v === '') delete next[p]; else next[p] = v
    if (old) return Object.keys(next).length ? list.map(c => (c === old ? { ...old, set: next } : c)) : list.filter(c => c !== old)
    return v ? [...list, { id: newChange(), kind: 'style', at, when, where, set: next, sample: sampleOf(el) }] : list
  }, `${at}${when}${where}${p}`)
  const has = (p: string) => mine?.set[p] !== undefined, px = (p: string) => parseFloat(mine?.set[p] ?? looks.getPropertyValue(p)) || (p === 'scale' && !has(p) ? 1 : 0)
  const num = (p: string, label: string, min: number, max: number, step = 1, unit = 'px', scale = 1) => <Num key={p} label={label} value={Math.round(px(p) * scale * 100) / 100} min={min} max={max} step={step} unit={scale === 1 ? unit : '%'} own={has(p)} onChange={v => set(p, `${v / scale}${scale === 1 ? unit : ''}`)} onReset={() => set(p, null)} />
  const say = (to: string) => edit(list => (said ? (to === said.from ? list.filter(c => c !== said) : list.map(c => (c.id === said.id ? { ...said, to } : c))) : [...list, { id: newChange(), kind: 'text', from: words!, to }]), `text${words}`)
  const up = [] as HTMLElement[]; for (let p = el.parentElement; p && p.id !== 'root' && p !== document.body && up.length < 5; p = p.parentElement) up.unshift(p)
  const place = (mine?.set.translate ?? '0px 0px').split(' ').map(v => parseFloat(v) || 0), shift = (x: number, y: number) => set('translate', x || y ? `${Math.round(x)}px ${Math.round(y)}px` : null)
  const drag = (what: 'w' | 'h' | 'wh' | 'move') => (e: Press) => {
    e.preventDefault(); e.stopPropagation()
    const x = e.clientX, y = e.clientY, r = el.getBoundingClientRect(), k = r.width / (el.offsetWidth || r.width) || 1, [tx = 0, ty = 0] = place
    const go = (m: PointerEvent) => { const dx = (m.clientX - x) / k, dy = (m.clientY - y) / k; if (what === 'move') return shift(tx + dx, ty + dy); if (what.includes('w')) set('width', `${Math.max(4, Math.round(r.width / k + dx))}px`); if (what.includes('h')) set('height', `${Math.max(4, Math.round(r.height / k + dy))}px`) }
    const end = () => { removeEventListener('pointermove', go); removeEventListener('pointerup', end) }
    addEventListener('pointermove', go); addEventListener('pointerup', end)
  }
  const flexy = /flex|grid/.test(looks.display)
  return <>
    <Frame el={el}><i className="ds-grip e" onPointerDown={drag('w')} /><i className="ds-grip s" onPointerDown={drag('h')} /><i className="ds-grip se" onPointerDown={drag('wh')} /><i className="ds-grip mv" title="Drag to move it" onPointerDown={drag('move')}><Move size={13} /></i></Frame>
    <p className="ds-path">{up.map((p, i) => <button key={i} type="button" onClick={() => choose(p)}>{sampleOf(p).tag.split('.').slice(0, 2).join('.')}</button>)}<b>{sampleOf(el).tag}</b></p>
    <label className="ds-field"><span>What it’s for</span><select value={at} onChange={e => usePick.setState({ at: e.target.value })}>{scopes.map(([v, name]) => <option key={v} value={v}>{name} ({find(v).length})</option>)}{!scopes.some(([v]) => v === at) && <option value={at}>Own choice</option>}</select></label>
    <div className="ds-two"><label className="ds-field"><span>While</span><select value={when} onChange={e => setWhen(e.target.value as When)}><option value="">it’s just there</option><option value=":hover">pointing at it</option><option value=":active">pressing it</option></select></label>
      <label className="ds-field"><span>In</span><select value={where} onChange={e => setWhere(e.target.value as Where)}><option value="both">both looks</option><option value="app">Application mode</option><option value="canvas">the canvas</option></select></label></div>
    {words !== null && <details open><summary>Words</summary><label className="ds-field"><textarea rows={words.length > 60 ? 3 : 1} value={said?.to ?? words} maxLength={400} onChange={e => say(e.target.value)} /></label><p className="dim">Changes these words everywhere they stand alone like this.</p></details>}
    <details open><summary>Colours</summary><Colour label="Text" value={mine?.set.color ?? looks.color} own={has('color')} onChange={v => set('color', v)} /><Colour label="Background" clear value={mine?.set.background ?? looks.backgroundColor} own={has('background')} onChange={v => set('background', v)} />{num('opacity', 'Visible', 0, 100, 1, '', 100)}</details>
    <details><summary>Text</summary>{num('font-size', 'Size', 8, 72, 0.5)}{num('font-weight', 'Weight', 100, 900, 50, '')}{num('line-height', 'Line height', 8, 90)}{num('letter-spacing', 'Between letters', -3, 12, 0.1)}
      <Segmented label="Side" value={looks.textAlign === 'start' ? 'left' : looks.textAlign} options={[['left', 'Left'], ['center', 'Middle'], ['right', 'Right']]} onChange={v => set('text-align', v)} /></details>
    <details><summary>Size</summary>{num('width', 'Width', 0, 1600)}{num('height', 'Height', 0, 1200)}{num('min-width', 'At least wide', 0, 1200)}{num('min-height', 'At least high', 0, 1200)}{num('scale', 'Scale', 10, 300, 1, '', 100)}{num('rotate', 'Turned', -180, 180, 1, 'deg')}</details>
    <details><summary>Space</summary><b>Inside</b>{SIDES.map(s => num(`padding-${s}`, s[0].toUpperCase() + s.slice(1), 0, 120))}<b>Around</b>{SIDES.map(s => num(`margin-${s}`, s[0].toUpperCase() + s.slice(1), -80, 120))}{flexy && num('gap', 'Between what’s in it', 0, 80)}</details>
    <details><summary>Edge</summary>{num('border-radius', 'Corners', 0, 60)}{num('border-width', 'Line', 0, 12)}
      <Pick label="Style of the line" value={mine?.set['border-style'] ?? ''} options={[['', 'As it was'], ['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted'], ['none', 'None']]} onChange={v => set('border-style', v)} /><Colour label="Colour of the line" value={mine?.set['border-color'] ?? looks.borderTopColor} own={has('border-color')} onChange={v => set('border-color', v)} /><Pick label="Shadow" value={mine?.set['box-shadow'] ?? ''} options={SHADOWS} onChange={v => set('box-shadow', v)} /></details>
    <details><summary>Place</summary><Pick label="Shown" value={mine?.set.display ?? ''} options={[['', 'As it was'], ['none', 'Hidden'], ['flex', 'Shown, as a row'], ['block', 'Shown, as a box']]} onChange={v => set('display', v)} />{flexy && LAYOUT.map(([p, label, options]) => <Pick key={p} label={label} value={mine?.set[p] ?? ''} options={[['', 'As it was'], ...options]} onChange={v => set(p, v)} />)}
      {num('order', 'Place in the row', -20, 20, 1, '')}<Num label="To the right" value={place[0]} min={-600} max={600} unit="px" own={has('translate')} onChange={v => shift(v, place[1])} onReset={() => set('translate', null)} /><Num label="Down" value={place[1] ?? 0} min={-600} max={600} unit="px" own={has('translate')} onChange={v => shift(place[0], v)} onReset={() => set('translate', null)} /></details>
    <details><summary>Anything else</summary><div className="ds-two"><select aria-label="Property" value={extra} onChange={e => setExtra(e.target.value)}><option value="">Pick a property</option>{PROPS.map(p => <option key={p}>{p}</option>)}</select>{extra && <input key={extra} aria-label="Its value" defaultValue={mine?.set[extra] ?? looks.getPropertyValue(extra)} onChange={e => { const v = e.target.value.trim(); if (!v || CSS.supports(extra, v)) set(extra, v || null) }} />}</div></details>
    <div className="ds-row"><button type="button" className="btn" onClick={() => goto('rules')}>What it does</button><button type="button" className="btn" onClick={() => goto('changes')}>Write a wish</button>{mine && <button type="button" className="btn" onClick={() => edit(l => l.filter(c => c.id !== mine.id))}><RotateCcw size={15} />Reset it</button>}</div>
  </>
}
/** For all pages, see Suite.tsx. */
export const Picking = () => { const picking = usePick(s => s.picking); return picking && <Picker then={picking} /> }
