/**
 * What the dev suite can change, and the file it exports. Nothing in here runs code: a change is always one of these shapes, and everything about it is
 * checked by `check` before it's used, also when a file is read back in. Used by web/src/dev/ and scripts/suite.ts.
 */
export const FORMAT = 'voidsync-suite'

/** Which look a change is for. */
export type Where = 'both' | 'app' | 'canvas'
/** While an element is just there, pointed at, or pressed. */
export type When = '' | ':hover' | ':active'
export interface Sample { /** `button.icon-btn` */ tag: string; text?: string; label?: string }
/** What a rule or an added button does: one of DEEDS, and what it needs to know. */
export interface Deed { id: string; with?: string }
export type Trigger = { on: 'click' | 'dblclick' | 'contextmenu' | 'hover'; at: string } | { on: 'key'; key: string } | { on: 'start' }
interface Base { id: string; /** Kept, but not in effect. */ off?: boolean; /** In the owner's words. */ note?: string }
export type Change = Base & (
  | { kind: 'knob'; knob: string; to: number | boolean }
  | { kind: 'var'; name: string; theme: 'dark' | 'light'; to: string }
  | { kind: 'style'; at: string; when: When; where: Where; set: Record<string, string>; sample?: Sample }
  | { kind: 'text'; from: string; to: string }
  | { kind: 'block'; block: string; set: BlockSet }
  | { kind: 'rule'; trigger: Trigger; do: Deed; /** Instead of what a click does otherwise. */ instead?: boolean; sample?: Sample }
  | { kind: 'add'; into: string; place: 'start' | 'end'; label: string; look: 'main' | 'plain' | 'quiet'; do: Deed; sample?: Sample }
  | { kind: 'note'; at?: string; text: string; sample?: Sample })
export type Kind = Change['kind']
export interface BlockSet { name?: string; blurb?: string; w?: number; h?: number; shelf?: string; place?: number; hidden?: boolean; config?: Record<string, string | number | boolean> }
export interface SuiteFile { format: typeof FORMAT; version: 1; app: string; made: string; /** The size of the window, as some changes only make sense at one. */ window?: string; changes: Change[] }

/** Classes used all over, which by themselves say nothing about where something is. */
export const EVERYWHERE = 'btn|icon-btn|row|row-btn|dim|primary|ghost|danger|scroll|pad|field|label|badge|avatar|chips|tabs|error|link|void|block|shell'
/** The properties that can be set, by what they're about. */
export const PROPS = ['color', 'background', 'opacity', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-align', 'text-transform', 'white-space', 'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'gap', 'border-width', 'border-style', 'border-color', 'border-radius', 'box-shadow',
  'display', 'flex-direction', 'flex-wrap', 'flex-grow', 'align-items', 'align-self', 'justify-content', 'order', 'overflow', 'z-index', 'translate', 'scale', 'rotate', 'filter', 'transition-duration', 'cursor'] as const
/** What can be done without code. `with` says what it asks for. */
export const DEEDS: { id: string; name: string; with?: 'block' | 'text' | 'element' | 'page' }[] = [
  { id: 'open', name: 'Open a block, or add it', with: 'block' }, { id: 'add', name: 'Add a new block', with: 'block' }, { id: 'menu', name: 'Open the block menu' }, { id: 'search', name: 'Open quick search' },
  { id: 'capture', name: 'Write a note over everything' }, { id: 'bell', name: 'Open the bell' }, { id: 'follows', name: 'Open Following' }, { id: 'friends', name: 'Show friends' }, { id: 'settings', name: 'Open a settings page', with: 'page' },
  { id: 'profile', name: 'Show your full profile' }, { id: 'mode', name: 'Switch between canvas and Application mode' }, { id: 'theme', name: 'Switch between dark and light' }, { id: 'tidy', name: 'Tidy up the board' }, { id: 'fit', name: 'Show the whole board' },
  { id: 'undo', name: 'Undo the last change to the board' }, { id: 'templates', name: 'Open the templates' }, { id: 'source', name: 'Find a picture’s source' }, { id: 'say', name: 'Show a message', with: 'text' }, { id: 'flip', name: 'Show or hide something', with: 'element' }]
export const PAGES = ['useful', 'looks', 'notifications', 'privacy', 'connections', 'app'] as const

export const MOST = 500
type Raw = Record<string, any>
const text = (v: unknown, max: number, min = 1): v is string => typeof v === 'string' && v.trim().length >= min && v.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v)
const some = <T extends string>(v: unknown, all: readonly T[]): v is T => all.includes(v as T)
/** Only ever a value: nothing that ends the rule, loads something or runs. */
export const safeValue = (v: unknown): v is string => text(v, 160) && !/[;{}<>@\\]|url\s*\(|image-set|image\s*\(|src\s*\(|element\s*\(|expression|javascript:|\/\*/i.test(v)
export const safeSelector = (v: unknown): v is string => text(v, 400) && !/[{}<;@\\]|\/\*|url\s*\(/.test(v)
const sample = (s: Raw | undefined): { sample?: Sample } => (s && text(s.tag, 160) ? { sample: { tag: s.tag, ...(text(s.text, 80) && { text: s.text }), ...(text(s.label, 80) && { label: s.label }) } } : {})
function deed(d: Raw | undefined): Deed | null {
  const known = DEEDS.find(x => x.id === d?.id)
  if (!known) return null
  if (!known.with) return { id: known.id }
  // That page's things are among the useful settings now.
  const w = known.with === 'page' && d!.with === 'account' ? 'useful' : d!.with
  if (known.with === 'element' ? !safeSelector(w) : known.with === 'page' ? !some(w, PAGES) : known.with === 'block' ? !/^[a-z]{2,20}$/.test(w) : !text(w, 200)) return null
  return { id: known.id, with: w }
}
function trigger(t: Raw | undefined): Trigger | null {
  if (t?.on === 'start') return { on: 'start' }
  if (t?.on === 'key') return text(t.key, 40) ? { on: 'key', key: t.key } : null
  return some(t?.on, ['click', 'dblclick', 'contextmenu', 'hover'] as const) && safeSelector(t!.at) ? { on: t!.on, at: t!.at } : null
}
function blockSet(s: Raw | undefined): BlockSet | null {
  const o: BlockSet = {}, n = (v: unknown, from: number, to: number): v is number => Number.isInteger(v) && (v as number) >= from && (v as number) <= to
  if (text(s?.name, 40)) o.name = s!.name; if (text(s?.blurb, 90)) o.blurb = s!.blurb; if (n(s?.w, 96, 2400)) o.w = s!.w; if (n(s?.h, 96, 2400)) o.h = s!.h
  if (text(s?.shelf, 40)) o.shelf = s!.shelf; if (n(s?.place, 0, 60)) o.place = s!.place; if (typeof s?.hidden === 'boolean') o.hidden = s.hidden
  const c = Object.entries((s?.config ?? {}) as Raw).filter(([k, v]) => /^[a-zA-Z]{1,30}$/.test(k) && !['constructor', 'prototype'].includes(k) && (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || text(v, 60))).slice(0, 20)
  if (c.length) o.config = Object.fromEntries(c)
  return Object.keys(o).length ? o : null
}
/** One change, cleaned: only what's known is kept. Null for anything else. */
export function toChange(c: Raw): Change | null {
  if (!c || typeof c !== 'object' || !/^[\w-]{1,40}$/.test(c.id)) return null
  const base = { id: c.id as string, ...(c.off === true && { off: true }), ...(text(c.note, 500) && { note: c.note as string }) }
  if (c.kind === 'knob') return /^[a-z][a-z-]{1,40}$/.test(c.knob) && (typeof c.to === 'boolean' || Number.isFinite(c.to)) ? { ...base, kind: 'knob', knob: c.knob, to: c.to } : null
  if (c.kind === 'var') return /^--[a-z][a-z0-9-]{0,40}$/.test(c.name) && safeValue(c.to) ? { ...base, kind: 'var', name: c.name, theme: c.theme === 'light' ? 'light' : 'dark', to: c.to } : null
  if (c.kind === 'style') {
    const set = Object.fromEntries(PROPS.flatMap(p => (safeValue(c.set?.[p]) ? [[p, c.set[p]]] : [])))
    return safeSelector(c.at) && Object.keys(set).length ? { ...base, kind: 'style', at: c.at, when: some(c.when, ['', ':hover', ':active'] as const) ? c.when : '', where: some(c.where, ['both', 'app', 'canvas'] as const) ? c.where : 'both', set, ...sample(c.sample) } : null
  }
  if (c.kind === 'text') return text(c.from, 400) && text(c.to, 400, 0) ? { ...base, kind: 'text', from: c.from, to: c.to } : null
  if (c.kind === 'block') { const set = blockSet(c.set); return /^[a-z]{2,20}$/.test(c.block) && set ? { ...base, kind: 'block', block: c.block, set } : null }
  if (c.kind === 'rule') { const t = trigger(c.trigger), d = deed(c.do); return t && d ? { ...base, kind: 'rule', trigger: t, do: d, ...(c.instead === true && { instead: true }), ...sample(c.sample) } : null }
  if (c.kind === 'add') { const d = deed(c.do); return d && safeSelector(c.into) && text(c.label, 60) ? { ...base, kind: 'add', into: c.into, place: c.place === 'start' ? 'start' : 'end', label: c.label, look: some(c.look, ['main', 'plain', 'quiet'] as const) ? c.look : 'plain', do: d, ...sample(c.sample) } : null }
  if (c.kind === 'note') return text(c.text, 4000) ? { ...base, kind: 'note', ...(safeSelector(c.at) && { at: c.at }), text: c.text, ...sample(c.sample) } : null
  return null
}
/** Reads an exported file. `dropped` is how many changes in it weren't understood. */
export function check(raw: unknown): { file: SuiteFile; dropped: number } {
  const f = raw as Raw
  if (!f || f.format !== FORMAT || !Array.isArray(f.changes)) throw new Error('That isn’t a file from the dev suite.')
  if (f.version !== 1) throw new Error('That file is from a newer VoidSync.')
  const seen = new Set<string>(), changes = (f.changes as Raw[]).slice(0, MOST).flatMap(c => { const x = toChange(c); if (!x || seen.has(x.id)) return []; seen.add(x.id); return [x] })
  return { file: { format: FORMAT, version: 1, app: text(f.app, 20) ? f.app : '?', made: text(f.made, 40) ? f.made : '', ...(text(f.window, 20) && { window: f.window }), changes }, dropped: f.changes.length - changes.length }
}

const doing = (d: Deed) => { const x = DEEDS.find(x => x.id === d.id)!; return x.name + (d.with ? `: ${d.with}` : '') }
/** One line about a change, for the list in the suite and the one scripts/suite.ts prints. */
export function inWords(c: Change): string {
  const at = 'sample' in c && c.sample ? c.sample.text ?? c.sample.label ?? c.sample.tag : ''
  if (c.kind === 'knob') return `${c.knob} is ${c.to}`
  if (c.kind === 'var') return `${c.name} is ${c.to} (${c.theme})`
  if (c.kind === 'style') return `${at || c.at}${{ '': '', ':hover': ', while pointing', ':active': ', while pressed' }[c.when]}${{ both: '', app: ', only Application mode', canvas: ', only canvas' }[c.where]}: ${Object.entries(c.set).map(([k, v]) => `${k} ${v}`).join(', ')}`
  if (c.kind === 'text') return `“${c.from}” says “${c.to}”`
  if (c.kind === 'block') return `${c.block}: ${Object.entries(c.set).map(([k, v]) => `${k} ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ')}`
  if (c.kind === 'rule') return `${c.trigger.on === 'key' ? c.trigger.key : c.trigger.on === 'start' ? 'When VoidSync opens' : `${{ click: 'Click', dblclick: 'Double-click', contextmenu: 'Right-click', hover: 'Point' }[c.trigger.on]} on ${at || c.trigger.at}`}: ${doing(c.do)}${c.instead ? ', instead of the usual' : ''}`
  if (c.kind === 'add') return `New button “${c.label}” in ${at || c.into}: ${doing(c.do)}`
  return `${at ? `${at}: ` : ''}${c.text}`
}
