/** The arrows between blocks, the dots they're pulled from, and their settings. */
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Cable, Check, Trash2 } from 'lucide-react'
import { wiresFor } from '../../../shared/wires.ts'
import { meta } from '../blocks/meta.ts'
import { arrowsOn, BELT, MAX_LABEL, routes, THICK, type Arrow, type Link } from '../lib/arrows.ts'
import { calm, nodeOf } from '../lib/motions.ts'
import { loadBelts } from '../lib/freight.ts'
import { layer, usePopover } from '../lib/popover.ts'
import { useBoard, type Rect } from '../state/board.ts'
import { DRAFT, draft, draftLink, drawn, keepStep, lastStyle, pullArrow, readArrow, redraw, removeArrow, useArrows, writeArrow } from '../state/arrows.ts'
import { deskId } from '../state/desks.ts'
import { chatFor, useChats } from '../state/wires.ts'
import { useUI } from '../state/ui.ts'
import { accents } from './BlockFrame.tsx'
import { Segmented, Toggle } from './ui.tsx'
import './arrows.css'

/** On the sides of a block or group. */
export const Ties = ({ id }: { id: string }) => <>{(['n', 'e', 's', 'w'] as const).map(s => <i key={s} className={`tie ${s}`} title="Drag to another block to connect them" onPointerDown={e => pullArrow(e, id, s)} />)}</>

const dashes = { solid: () => undefined, dashed: (w: number) => `${w * 3} ${w * 2.8}`, dotted: (w: number) => `0 ${w * 2.3}` }
const inks = (a: Pick<Link, 'line' | 'width'>) => (a.line === 'belt' ? undefined : { strokeWidth: THICK[a.width], strokeDasharray: dashes[a.line](THICK[a.width]) })
/** A conveyor belt: strokes on top of each other along the same way. A chevron is made of dashes, narrower and further ahead each time. */
const LAYERS = 6
function Belt({ width, ends }: Pick<Link, 'width' | 'ends'>) {
  const w = BELT[width], top = w * .72, gap = w * .95, mark = w * .3, back = ends === 'start'
  return (
    <g className={`run ${back ? 'back' : ''} ${ends === 'none' ? 'still' : ''}`} style={{ '--gap': `${-gap}px` } as any}>
      <path className="edge" strokeWidth={w + 3} /><path className="rail" strokeWidth={w} /><path className="bolts" strokeWidth={w} strokeDasharray={`1.5 ${gap / 2 - 1.5}`} />
      <path className="edge" strokeWidth={top + 3} />
      {Array.from({ length: LAYERS }, (_, i) => {
        const wide = top * (1 - i / LAYERS), ahead = (back ? LAYERS - 1 - i : i) * top / LAYERS / 2
        return <Fragment key={i}><path className="plate" strokeWidth={wide} /><path className="seam" strokeWidth={wide} strokeDasharray={`1.2 ${gap / 2 - 1.2}`} /><path className="mark" strokeWidth={wide} strokeDasharray={`0 ${ahead} ${mark} ${gap - ahead - mark}`} /></Fragment>
      })}
    </g>
  )
}
const kind = (a: Pick<Link, 'line' | 'color'>) => (a.line === 'belt' ? `belt ${hueOf(a.color) ? 'tinted' : ''}` : '')
const hueOf = (color?: string) => (color && accents[color] !== undefined ? { '--hue': accents[color] } as any : undefined)

export function Arrows() {
  const blocks = useBoard(s => s.blocks), focus = useBoard(s => s.focus), board = useBoard(s => (s.loaded ? s.board : '')), open = useArrows(s => s.open)
  const list = useMemo(() => arrowsOn(blocks).filter(a => !focus || (focus.rects[a.from] && focus.rects[a.to])), [blocks, focus])
  const box = useRef<HTMLDivElement>(null), links = useRef(list), seen = useRef({ board: '', ids: new Set<string>() })
  links.current = list
  const name = (id: string) => blocks[id].title || meta[blocks[id].type].name

  // Blocks move in many ways: dragged here or by others, or springing into place. So the arrows go by where they're seen, for as long as anything moves.
  const follow = useMemo(() => {
    const was = new Map<string, string>()
    let raf = 0, still = 0
    const draw = () => {
      if (!box.current) return false
      const pulled = draftLink(), all = pulled ? [...links.current, pulled] : links.current, rects: Record<string, Rect> = {}
      for (const id of new Set(all.flatMap(l => [l.from, l.to]))) {
        const node = nodeOf(id)
        if (!node?.offsetWidth) continue
        const m = new DOMMatrix(getComputedStyle(node).transform)
        rects[id] = { x: m.e, y: m.f, w: node.offsetWidth, h: node.offsetHeight }
      }
      if (draft.now && !draft.now.to) rects[DRAFT] = { ...draft.now.at, w: 0, h: 0 }
      const now = new Map(routes(all, rects).map(r => [r.id, r]))
      let moved = false
      for (const g of box.current.querySelectorAll<SVGGElement>('g[data-arrow]')) {
        const id = g.dataset.arrow!, r = now.get(id), key = r ? r.d + r.tips.join('') : ''
        if (was.get(id) === key && g.dataset.set) continue
        moved = true; was.set(id, key); g.dataset.set = '1'
        g.style.display = r ? '' : 'none'
        const [reach, line, tips, belt] = g.children, label = box.current.querySelector<HTMLElement>(`button[data-arrow="${id}"]`)
        if (label) label.hidden = !r
        if (!r) continue
        reach.setAttribute('d', r.d + r.tips.join('')); line.setAttribute('d', r.d); tips.setAttribute('d', r.tips.join(''))
        for (const p of belt?.children ?? []) p.setAttribute('d', r.d)
        if (belt) box.current.querySelector<HTMLElement>(`[data-freight="${id}"]`)?.style.setProperty('--way', `path("${r.d}")`)
        if (label) label.style.translate = `${r.mid.x}px ${r.mid.y}px`
      }
      return moved
    }
    const step = () => { still = draw() ? 0 : still + 1; raf = still < 12 ? requestAnimationFrame(step) : 0 }
    return { draw, start: () => { still = 0; raf ||= requestAnimationFrame(step) }, stop: () => { cancelAnimationFrame(raf); raf = 0 } }
  }, [])
  useEffect(() => { redraw.run = follow.draw; return () => { redraw.run = () => {}; follow.stop() } }, [follow])
  const tied = [...new Set(list.flatMap(a => [a.from, a.to]))].join()
  useLayoutEffect(() => {
    if (!tied) return
    const watch = new MutationObserver(follow.start)
    for (const id of tied.split(',')) { const node = nodeOf(id); if (node) watch.observe(node, { attributes: true, attributeFilter: ['style'] }) }
    follow.start()
    return () => watch.disconnect()
  }, [tied, board, follow])
  useLayoutEffect(() => {
    for (const g of box.current!.querySelectorAll<SVGGElement>('g[data-arrow]')) delete g.dataset.set
    follow.draw()
    // One that someone else added, or that came back, draws itself.
    const before = seen.current, ids = new Set(list.map(a => a.id))
    if (before.board === board && !focus) for (const id of ids) {
      if (before.ids.has(id) || drawn.delete(id)) continue
      const g = box.current!.querySelector(`g[data-arrow="${id}"]`), line = g?.children[1] as SVGPathElement | undefined, rest = [g?.children[2], box.current!.querySelector(`button[data-arrow="${id}"]`)]
      if (!line?.getAttribute('d')) continue
      const long = line.getTotalLength()
      if (calm() || g!.children[3]) g!.animate({ opacity: [0, 1] }, 250); else line.animate({ strokeDasharray: [`0 ${long + 9}`, `${long} 9`] }, { duration: 480, easing: 'cubic-bezier(.4,0,.2,1)' })
      for (const n of rest) n?.animate({ opacity: [0, 1] }, { duration: 200, delay: calm() ? 0 : 400, fill: 'backwards' })
    }
    seen.current = { board, ids: focus ? before.ids : ids }
  }, [list, board, focus, follow])

  const belts = list.some(a => a.line === 'belt' && a.ends !== 'none' && !a.empty)
  useEffect(() => (belts ? loadBelts(box.current!) : undefined), [belts])
  const show = (a: Link, x: number, y: number) => useArrows.setState({ open: { from: a.from, id: a.id, x, y } })
  const shown = open && list.find(a => a.id === open.id && a.from === open.from), next = lastStyle()
  return (
    <div className="arrows" ref={box}>
      <svg width="1" height="1">
        {list.map(a => (
          <g key={a.id} data-arrow={a.id} className={`arrow ${kind(a)} ${shown?.id === a.id ? 'on' : ''}`} style={hueOf(a.color)}>
            <path className="reach" style={a.line === 'belt' ? { strokeWidth: BELT[a.width] + 14 } : undefined} role="button" tabIndex={0} aria-haspopup="dialog" aria-label={`Arrow from ${name(a.from)} to ${name(a.to)}${a.label ? `: ${a.label}` : ''}`} onClick={e => show(a, e.clientX, e.clientY)} onContextMenu={e => { e.preventDefault(); e.stopPropagation(); show(a, e.clientX, e.clientY) }}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { const r = e.currentTarget.getBoundingClientRect(); show(a, r.x + r.width / 2, r.y + r.height / 2) } else if (e.key === 'Delete' || e.key === 'Backspace') removeArrow(a.from, a.id); else return; e.preventDefault() }} />
            <path className="line" style={inks(a)} /><path className="tips" />
            {a.line === 'belt' && <Belt width={a.width} ends={a.ends} />}
          </g>
        ))}
        <g data-arrow={DRAFT} className={`arrow draft ${kind(next)}`} style={{ display: 'none', ...hueOf(next.color) }}><path className="reach" /><path className="line" style={inks(next)} /><path className="tips" />{next.line === 'belt' && <Belt width={next.width} ends={next.ends} />}</g>
      </svg>
      {list.map(a => a.line === 'belt' && a.ends !== 'none' && !a.empty && <div key={a.id} className="freight" data-freight={a.id} data-from={a.ends === 'start' ? a.to : a.from} data-back={a.ends === 'start' || undefined} data-width={BELT[a.width]} />)}
      {list.map(a => a.label && <button key={a.id} type="button" tabIndex={-1} data-arrow={a.id} className={`arrow ${kind(a)}`} style={hueOf(a.color)} onClick={e => show(a, e.clientX, e.clientY)} onContextMenu={e => { e.preventDefault(); e.stopPropagation(); show(a, e.clientX, e.clientY) }}>{a.label}</button>)}
      {open && shown && createPortal(<Settings key={open.id} {...open} arrow={shown} />, layer())}
    </div>
  )
}

/** A little picture of a choice. */
const Look = ({ name, d, children, ...line }: { name: string; d?: string; children?: ReactNode; strokeWidth?: number; strokeDasharray?: string }) =>
  <svg className="look" width="30" height="18" viewBox="0 0 30 18" role="img" aria-label={name}><title>{name}</title><path d={d ?? 'M3 9H27'} {...line} />{children}</svg>
const right = <path d="M20 4.5L27 9L20 13.5" />, left = <path d="M10 4.5L3 9L10 13.5" />

function Settings({ from, id, x, y, arrow }: { from: string; id: string; x: number; y: number; arrow: Link }) {
  const close = () => useArrows.setState({ open: null }), el = usePopover({ x: x + 10, y: y + 10 }, close), input = useRef<HTMLInputElement>(null)
  useEffect(() => { input.current!.focus({ preventScroll: true }) }, [])
  // Everything changed while it's open is undone in one go.
  useEffect(() => {
    const before = readArrow(from, id)
    return () => { const now = readArrow(from, id); if (before && now && JSON.stringify(now) !== JSON.stringify(before)) keepStep(from, id, before) }
  }, [from, id])
  const set = (p: Partial<Arrow>) => { const now = readArrow(from, id); if (now) writeArrow(from, id, { ...now, ...p }) }
  const belt = arrow.line === 'belt', plain = belt ? 'Yellow, as on a basic belt' : 'Your accent colour'
  return (
    <div ref={el} className="tie-settings" role="dialog" aria-label="Arrow" popover="manual" tabIndex={-1} onContextMenu={e => e.stopPropagation()}
      onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && e.target === input.current)) { e.preventDefault(); close() } }}>
      <input ref={input} defaultValue={arrow.label ?? ''} maxLength={MAX_LABEL} placeholder="Add a label" aria-label="Label" onChange={e => set({ label: e.target.value.trim() || undefined })} />
      <Does from={from} arrow={arrow} set={set} />
      {/* A belt runs one way, so both ways and no direction become forwards. */}
      <Segmented label="Skin" value={belt ? 'belt' : 'line'} onChange={v => (v === 'belt') !== belt && set(v === 'belt' ? { line: 'belt', ends: arrow.ends === 'start' ? 'start' : 'end' } : { line: 'solid' })} options={[['line', 'Line'], ['belt', 'Conveyor belt']]} />
      <Segmented label="Shape" value={arrow.shape} onChange={shape => set({ shape })} options={[['curve', <Look name="Curved" d="M3 14C15 14 15 4 27 4" />], ['straight', <Look name="Straight" d="M3 14L27 4" />], ['angle', <Look name="Angled" d="M3 14H12Q15 14 15 11V7Q15 4 18 4H27" />]]} />
      {belt && arrow.ends !== 'none' && <Toggle label="Carry pictures" on={!arrow.empty} onChange={on => set({ empty: on ? undefined : true })} />}
      {!belt && <Segmented label="Line" value={arrow.line} onChange={line => set({ line })} options={[['solid', <Look name="Solid" />], ['dashed', <Look name="Dashed" strokeDasharray="5 4.5" />], ['dotted', <Look name="Dotted" strokeDasharray="0 4.8" />]]} />}
      <Segmented label="Thickness" value={arrow.width} onChange={width => set({ width })} options={[['thin', <Look name="Thin" strokeWidth={1.5} />], ['medium', <Look name="Medium" strokeWidth={3} />], ['thick', <Look name="Thick" strokeWidth={5} />]]} />
      <Segmented label="Direction" value={arrow.ends} onChange={ends => set({ ends })} options={belt ? [['end', <Look name="Forwards">{right}</Look>], ['start', <Look name="Backwards">{left}</Look>], ['none', <Look name="Standing still" d="M11 4V14M19 4V14" />]] : [['end', <Look name="Forwards">{right}</Look>], ['start', <Look name="Backwards">{left}</Look>], ['both', <Look name="Both ways">{left}{right}</Look>], ['none', <Look name="Just a line" />]]} />
      {!belt && arrow.ends !== 'none' && <Segmented label="Ends" value={arrow.tip} onChange={tip => set({ tip })} options={[['arrow', <Look name="Arrowhead">{right}</Look>], ['dot', <Look name="Dot"><circle cx="24" cy="9" r="4" /></Look>]]} />}
      <div className={`swatches ${belt ? 'belt' : ''}`} role="radiogroup" aria-label="Colour">
        {[undefined, ...Object.keys(accents)].map(c => <button key={c ?? ''} type="button" role="radio" aria-checked={arrow.color === c} className={c ? '' : 'site'} title={c ? c[0].toUpperCase() + c.slice(1) : plain} aria-label={c ?? plain} style={hueOf(c)} onClick={() => set({ color: c })}>{arrow.color === c && <Check size={14} />}</button>)}
      </div>
      <button type="button" className="btn ghost danger" onClick={() => removeArrow(from, id)}><Trash2 size={15} />Remove</button>
    </div>
  )
}
/** What it does besides looking good. */
function Does({ from, arrow, set }: { from: string; arrow: Link; set: (p: Partial<Arrow>) => void }) {
  const a = useBoard(s => s.blocks[from]), b = useBoard(s => s.blocks[arrow.to]), chats = useChats()
  if (!a || !b) return null
  const able = wiresFor(a.type, b.type, !!deskId(a.board))
  return (
    <section className="does">
      {able.map(w => w.always ? <p key={w.id}><b>{w.name}</b><small>{w.text}</small></p> : <Fragment key={w.id}>
        <Toggle label={w.name} hint={w.text} on={arrow.does === w.id} onChange={on => set({ does: on ? w.id : undefined, ...(on && w.chat && !arrow.chat && { chat: chatFor(a, b) }) })} />
        {arrow.does === w.id && w.chat && [a.type, b.type].includes('chat') && (chats.length ? <select aria-label="Chat" value={arrow.chat ?? ''} onChange={e => set({ chat: +e.target.value })}>
          {!chats.some(c => c.id === arrow.chat) && <option value={arrow.chat ?? ''} disabled>Pick a chat</option>}{chats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select> : <small>You have no chats yet.</small>)}
      </Fragment>)}
      <button type="button" className="as-link" onClick={() => { useArrows.setState({ open: null }); useUI.setState({ wires: from }) }}><Cable size={14} />{able.length ? 'What else can arrows do?' : 'Only for show. What can arrows do?'}</button>
    </section>
  )
}
