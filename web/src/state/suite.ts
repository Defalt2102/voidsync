/** The dev suite's changes, kept in this browser alone. What they do: web/src/dev/, which is only loaded for admins who use it. `/?dev=off` opens VoidSync without them. */
import { create } from 'zustand'
import { MOST, toChange, type Change } from '../../../shared/suite.ts'

const KEY = 'voidsync-suite'
/** Opened without the changes, in case one made VoidSync unusable. */
export const ASLEEP = new URLSearchParams(location.search).get('dev') === 'off'
const load = (): Change[] => { try { return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as any[]).slice(0, MOST).flatMap(c => toChange(c) ?? []) } catch { return [] } }
interface Suite { changes: Change[]; past: Change[][]; future: Change[][]; open: boolean; /** Showing it as it was, to compare. */ bare: boolean }
export const useSuite = create<Suite>(() => ({ changes: load(), past: [], future: [], open: false, bare: ASLEEP }))

let last = '', at = 0
/** `what` names an edit that goes on, such as a slider being dragged, so it's one step back and not a hundred. */
export function edit(f: (all: Change[]) => Change[], what = '') {
  const s = useSuite.getState(), changes = f(s.changes).slice(0, MOST), on = !!what && what === last && Date.now() - at < 900
  last = what; at = Date.now()
  set({ changes, future: [], ...(!on && { past: [...s.past, s.changes].slice(-100) }) })
}
function set(p: Partial<Suite>) { useSuite.setState(p); try { if (p.changes!.length) localStorage.setItem(KEY, JSON.stringify(p.changes)); else localStorage.removeItem(KEY) } catch { /* private mode */ } }
export function back() { const { past, changes, future } = useSuite.getState(); last = ''; if (past.length) set({ changes: past[past.length - 1], past: past.slice(0, -1), future: [changes, ...future] }) }
export function forth() { const { past, changes, future } = useSuite.getState(); last = ''; if (future.length) set({ changes: future[0], past: [...past, changes], future: future.slice(1) }) }
export const newChange = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
export const change = (id: string, p: Partial<Change>, what?: string) => edit(all => all.map(c => (c.id === id ? { ...c, ...p } as Change : c)), what)
export const drop = (id: string) => edit(all => all.filter(c => c.id !== id))
