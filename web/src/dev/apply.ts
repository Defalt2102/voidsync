/** Puts the changes of the dev suite into the running page, and takes them out again. Everything goes through the browser's own style sheets and text nodes, never through HTML or code. */
import type { BlockType } from '../../../shared/types.ts'
import type { Change, Deed, Trigger } from '../../../shared/suite.ts'
import { blockOrder, meta, shelves } from '../blocks/meta.ts'
import { comboOf } from '../lib/capture/keys.ts'
import { turn } from '../lib/knobs.ts'
import { useBoard } from '../state/board.ts'
import { run } from './deeds.ts'

type Of<K extends Change['kind']> = Extract<Change, { kind: K }>
const only = <K extends Change['kind']>(all: Change[], kind: K) => all.filter((c): c is Of<K> => c.kind === kind)
/** The suite itself never changes. */
const SELF = '.devsuite, .devsuite *'
/** What people wrote stays what they wrote. */
const THEIRS = '.devsuite, .msg p, .tweet, .notepad, .prose, [contenteditable], textarea, script, style'
export const find = (at: string, inside: ParentNode = document) => { try { return [...inside.querySelectorAll<HTMLElement>(`:is(${at}):not(${SELF})`)] } catch { return [] } }

/* ---------- Looks ---------- */
const sheet = new CSSStyleSheet(), flipped = new Set<string>(), scope = { both: '', app: 'body:has(.app-mode) ', canvas: 'body:not(:has(.app-mode)) ' }
function paint(all: Change[]) {
  while (sheet.cssRules.length) sheet.deleteRule(0)
  const rule = (selector: string, set: Record<string, string>) => { try { const { style } = sheet.cssRules[sheet.insertRule(`${selector} {}`, sheet.cssRules.length)] as CSSStyleRule; for (const [k, v] of Object.entries(set)) style.setProperty(k, v, 'important') } catch { /* Typed by hand, and not a selector. */ } }
  for (const c of only(all, 'var')) rule(`:root[data-theme=${c.theme}]`, { [c.name]: c.to })
  const gone = new Set<string>()
  for (const c of only(all, 'style')) {
    const { display, ...rest } = c.set, shown = display === 'none' && flipped.has(c.at)
    if (display === 'none') gone.add(c.at)
    rule(`${scope[c.where]}:is(${c.at}):not(${SELF})${c.when}`, shown || display === undefined ? rest : c.set)
  }
  for (const at of flipped) if (!gone.has(at)) rule(`:is(${at}):not(${SELF})`, { display: 'none' })
}
let now: Change[] = []
/** Shows what's hidden and hides what's there. */
export function flip(at: string) { if (!flipped.delete(at)) flipped.add(at); paint(now) }

/* ---------- Words and buttons in the page ---------- */
const ATTRS = ['placeholder', 'aria-label', 'title'] as const
let words = new Map<string, string>(), adds: Of<'add'>[] = [], swapped: { undo: () => void }[] = []
function reword(root: Node) {
  if (!words.size) return
  const box = root instanceof Element ? root : root.parentElement
  if (!box || box.closest(THEIRS)) return
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: n => (n instanceof Element && n.matches(THEIRS) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) })
  for (let n: Node | null = root; n; n = walk.nextNode()) {
    if (n instanceof Text) { const was = n.data, to = words.get(was.trim()); if (to !== undefined) { const t = n, next = was.replace(was.trim(), () => to); t.data = next; swapped.push({ undo: () => { if (t.data === next) t.data = was } }) } }
    else if (n instanceof Element) for (const a of ATTRS) { const el = n, was = el.getAttribute(a), to = was && words.get(was); if (to) { el.setAttribute(a, to); swapped.push({ undo: () => { if (el.getAttribute(a) === to) el.setAttribute(a, was) } }) } }
  }
}
function place() {
  for (const c of adds) for (const into of find(c.into).slice(0, 200)) {
    if ([...into.children].some(k => (k as HTMLElement).dataset.devAdd === c.id)) continue
    const b = document.createElement('button')
    b.type = 'button'; b.dataset.devAdd = c.id; b.className = `btn ${{ main: 'primary', plain: '', quiet: 'ghost' }[c.look]}`; b.textContent = c.label
    b.addEventListener('click', e => { e.stopPropagation(); run(c.do, b) })
    if (c.place === 'start') into.prepend(b); else into.append(b)
  }
}
const own = (n: Node) => n instanceof HTMLElement && !!(n.dataset.devAdd || n.closest('.devsuite'))
let due = 0
const watcher = new MutationObserver(list => {
  // React writes its own text again now and then.
  for (const m of list) if (m.type === 'characterData') reword(m.target); else for (const n of m.addedNodes) if (!own(n)) reword(n)
  if (adds.length && !due) due = requestAnimationFrame(() => { due = 0; place() })
})
function write(all: Change[]) {
  watcher.disconnect()
  for (const s of swapped.reverse()) s.undo()
  swapped = []; document.querySelectorAll('[data-dev-add]').forEach(b => b.remove())
  words = new Map(only(all, 'text').map(c => [c.from.trim(), c.to])); adds = only(all, 'add')
  if (!words.size && !adds.length) return
  reword(document.body); place()
  watcher.observe(document.body, { childList: true, subtree: true, characterData: true })
}

/* ---------- Blocks ---------- */
const first = { meta: structuredClone(meta), shelves: structuredClone(shelves) }
function stock(all: Change[]) {
  for (const t of Object.keys(meta) as BlockType[]) Object.assign(meta[t], structuredClone(first.meta[t]))
  first.shelves.forEach((s, i) => { shelves[i].types = [...s.types] })
  for (const { block, set } of only(all, 'block')) {
    const t = block as BlockType, m = meta[t], shelf = shelves.find(s => s.types.includes(t))
    if (!m) continue
    const { shelf: to, place: at, hidden, config, ...plain } = set
    Object.assign(m, plain); if (config) m.config = { ...m.config, ...config }
    if (!shelf) continue
    const was = shelf.types.indexOf(t), next = shelves.find(s => s.name === to) ?? shelf
    if (hidden || to || at !== undefined) shelf.types.splice(was, 1)
    if (!hidden && (to || at !== undefined)) next.types.splice(at ?? next.types.length, 0, t)
  }
  blockOrder.splice(0, blockOrder.length, ...shelves.flatMap(s => s.types))
}

/* ---------- Rules ---------- */
let rules: Of<'rule'>[] = [], started = false
const typing = (e: Event) => e.target instanceof Element && !!e.target.closest('input, textarea, select, [contenteditable]')
/** Runs the rules for something that happened. Whether one of them took it over. */
function happen(on: Trigger['on'], fits: (t: Trigger) => Element | true | null): boolean {
  let taken = false
  for (const r of rules) if (r.trigger.on === on) { const by = fits(r.trigger); if (by) { taken ||= !!r.instead; act(r.do, by === true ? undefined : by) } }
  return taken
}
// Not in the middle of the click itself, or what it opens would close again at once.
const act = (d: Deed, by?: Element) => setTimeout(() => run(d, by), 0)
const over = (e: Event) => (t: Trigger) => { try { return 'at' in t && e.target instanceof Element && !e.target.closest('.devsuite') ? e.target.closest(t.at) : null } catch { return null } }
const mine = (e: Event) => { if (happen(e.type as 'click', over(e))) { e.preventDefault(); e.stopImmediatePropagation() } }
const hover = (e: PointerEvent) => { happen('hover', t => { const el = over(e)(t); return el && !(e.relatedTarget instanceof Node && el.contains(e.relatedTarget)) ? el : null }) }
const press = (e: KeyboardEvent) => { if (e.repeat || (typing(e) && !e.ctrlKey && !e.altKey && !e.metaKey)) return; const combo = comboOf(e); if (happen('key', t => (t.on === 'key' && t.key === combo) || null)) { e.preventDefault(); e.stopImmediatePropagation() } }
let listening = false
function listen(all: Change[]) {
  rules = only(all, 'rule')
  if (!!rules.length !== listening) {
    listening = !listening
    const how = listening ? addEventListener : removeEventListener
    for (const t of ['click', 'dblclick', 'contextmenu'] as const) how(t, mine, true)
    how('pointerover', hover as EventListener, true); how('keydown', press as EventListener, true)
  }
  if (!started) { started = true; setTimeout(() => happen('start', () => true), 900) }
}

/** All of them at once. An empty list puts everything back. */
export function apply(changes: Change[]) {
  const before = now
  now = changes.filter(c => !c.off)
  const differ = (...kinds: Change['kind'][]) => { const of = (l: Change[]) => JSON.stringify(l.filter(c => kinds.includes(c.kind))); return of(before) !== of(now) }
  if (!document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  if (differ('style', 'var')) paint(now)
  if (differ('text', 'add')) write(now)
  const knobs = differ('knob'), stocked = differ('block')
  if (knobs) turn(Object.fromEntries(only(now, 'knob').map(c => [c.knob, c.to])))
  if (stocked) stock(now)
  // Drawn anew with the new names and values.
  if (knobs || stocked) useBoard.setState(s => ({ blocks: Object.fromEntries(Object.entries(s.blocks).map(([id, b]) => [id, { ...b }])) }))
  listen(now)
}
