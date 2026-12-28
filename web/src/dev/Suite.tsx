/** The dev suite: a window over the running app, for changing how it looks and works without code. Admins only. The changes stay in this browser until they're exported. */
import { useEffect, useRef, useState, type PointerEvent as Press } from 'react'
import { Blocks, Crosshair, Download, ListChecks, Minus, Palette, Redo2, SlidersHorizontal, Undo2, X, Zap } from 'lucide-react'
import { FORMAT, type SuiteFile } from '../../../shared/suite.ts'
import { IconButton } from '../components/ui.tsx'
import { save } from '../lib/save.ts'
import { ASLEEP, back, forth, useSuite } from '../state/suite.ts'
import { toast } from '../state/ui.ts'
import { apply } from './apply.ts'
import { Changes } from './Changes.tsx'
import { ElementPage, Picking, usePick } from './Element.tsx'
import { BlockPage, Theme, Values } from './Pages.tsx'
import { Rules } from './Rules.tsx'
import './suite.css'

const TABS = [['element', 'Elements', Crosshair, ElementPage], ['values', 'Values', SlidersHorizontal, Values], ['theme', 'Colours', Palette, Theme], ['blocks', 'Blocks', Blocks, BlockPage], ['rules', 'Rules', Zap, Rules], ['changes', 'Changes', ListChecks, Changes]] as const
export type Tab = (typeof TABS)[number][0]

export default function Suite() {
  const { changes, open, bare } = useSuite()
  useEffect(() => { apply(bare ? [] : changes) }, [changes, bare])
  useEffect(() => () => apply([]), [])
  return open ? <Window /> : null
}

export function exported(): SuiteFile { return { format: FORMAT, version: 1, app: __VERSION__, made: new Date().toISOString(), window: `${innerWidth}x${innerHeight}`, changes: useSuite.getState().changes } }
function download() { save(new Blob([JSON.stringify(exported(), null, 2)], { type: 'application/json' }), `voidsync-changes-${__VERSION__}-${new Date().toISOString().slice(0, 10)}.json`); toast('Saved. Send that file to whoever builds VoidSync.') }

function Window() {
  const { changes, past, future, bare } = useSuite(), [tab, setTab] = useState<Tab>('element'), [small, setSmall] = useState(false), box = useRef<HTMLElement>(null), Page = TABS.find(t => t[0] === tab)![3], picking = usePick(s => !!s.picking)
  // Over dialogs too, each of which comes to the front when it opens.
  useEffect(() => { const el = box.current!, up = () => { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover() }; up(); addEventListener('overlay', up); return () => removeEventListener('overlay', up) }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || !box.current!.contains(document.activeElement) || (e.target as HTMLElement).matches('textarea, input:not([type=range], [type=color], [type=checkbox])')) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.shiftKey) forth(); else back() }
    addEventListener('keydown', key, true); return () => removeEventListener('keydown', key, true)
  }, [])
  const move = (e: Press) => {
    if ((e.target as HTMLElement).closest('button')) return
    const el = box.current!, r = el.getBoundingClientRect(), dx = e.clientX - r.x, dy = e.clientY - r.y
    const go = (m: PointerEvent) => { Object.assign(el.style, { left: `${Math.max(60 - r.width, Math.min(innerWidth - 60, m.clientX - dx))}px`, top: `${Math.max(0, Math.min(innerHeight - 44, m.clientY - dy))}px`, right: 'auto' }) }, end = () => { removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end) }
    addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end)
  }
  const on = changes.filter(c => !c.off).length
  return (
    <aside ref={box} popover="manual" className={`devsuite ${small || picking ? 'small' : ''}`} aria-label="Dev suite">
      <header onPointerDown={move}><b>Dev suite</b><span className="grow" />
        <IconButton label="Undo" disabled={!past.length} onClick={back}><Undo2 size={16} /></IconButton><IconButton label="Redo" disabled={!future.length} onClick={forth}><Redo2 size={16} /></IconButton>
        <IconButton label={small ? 'Show it all' : 'Make it small'} onClick={() => setSmall(!small)}><Minus size={16} /></IconButton><IconButton label="Close. Your changes stay" onClick={() => { usePick.setState({ el: null, picking: null }); useSuite.setState({ open: false }) }}><X size={17} /></IconButton></header>
      <div className="ds-body" hidden={small || picking}>
        <nav role="tablist">{TABS.map(([id, name, Icon]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}><Icon size={16} />{name}{id === 'changes' && changes.length > 0 && <small>{changes.length}</small>}</button>)}</nav>
        {ASLEEP && bare && <p className="ds-tip">Your changes are paused, as you opened VoidSync with <code>?dev=off</code>. <button type="button" onClick={() => useSuite.setState({ bare: false })}>Turn them on</button></p>}
        <div className="ds-page scroll"><Page goto={setTab} /></div>
        <footer><button type="button" className="btn" disabled={!on} aria-pressed={bare} onClick={() => useSuite.setState({ bare: !bare })}>{bare ? 'Show my changes' : 'Show the original'}</button>
          <button type="button" className="btn primary" disabled={!changes.length} onClick={download}><Download size={16} />Export</button></footer>
      </div>
      <Picking />
      {picking && <p className="ds-tip">Click anything in VoidSync, or with Alt for the exact piece under the pointer. Esc stops.</p>}
    </aside>
  )
}
