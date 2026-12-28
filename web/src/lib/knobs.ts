/**
 * Numbers and switches that decide how things feel, in one place, so the dev suite can change them while VoidSync runs. Ask with `knob('id')` where it's
 * used, not once at the top of a file. A new one needs a line here and nothing else: the suite lists them by itself.
 */
export interface Knob { id: string; group: string; name: string; hint?: string; value: number | boolean; min?: number; max?: number; step?: number; unit?: string }
const all = [
  { id: 'group-hold', group: 'Application mode', name: 'Holding two blocks together makes a group after', value: 3000, min: 300, max: 8000, step: 100, unit: 'ms' },
  { id: 'drag-open', group: 'Application mode', name: 'Holding a picture over a block or chat opens it after', value: 1000, min: 200, max: 6000, step: 100, unit: 'ms' },
  { id: 'group-min', group: 'Application mode', name: 'A group falls apart below this many blocks', value: 2, min: 1, max: 4, step: 1 },
  { id: 'glide', group: 'Application mode', name: 'Rows glide to their new place in', value: 220, min: 0, max: 1200, step: 10, unit: 'ms' },
  { id: 'kept-panes', group: 'Application mode', name: 'Blocks that stay loaded behind the open one', hint: 'More open faster, but use more memory.', value: 3, min: 0, max: 10, step: 1 },
  { id: 'people-inside', group: 'Application mode', name: 'People shown below a watchroom', value: 8, min: 0, max: 30, step: 1 },
  { id: 'dive', group: 'Black hole when switching', name: 'Fall through the black hole', hint: 'Off: it switches at once.', value: true },
  { id: 'dive-speed', group: 'Black hole when switching', name: 'Speed', value: 1, min: 0.25, max: 3, step: 0.05, unit: '×' },
  { id: 'dive-swirl', group: 'Black hole when switching', name: 'How far everything turns', value: 1, min: 0, max: 4, step: 0.1, unit: '×' },
  { id: 'dive-size', group: 'Black hole when switching', name: 'Size of the black hole before the fall', value: 1, min: 0.3, max: 4, step: 0.1, unit: '×' },
  { id: 'zoom-speed', group: 'Canvas', name: 'Zoom speed of the mouse wheel', value: 1, min: 0.2, max: 4, step: 0.1, unit: '×' },
  { id: 'zoom-glide', group: 'Canvas', name: 'How directly the zoom follows', hint: 'Lower glides longer.', value: 0.24, min: 0.05, max: 1, step: 0.01 },
  { id: 'snap', group: 'Canvas', name: 'Blocks click to others from', value: 7, min: 0, max: 40, step: 1, unit: 'px' },
  { id: 'lens', group: 'Canvas', name: 'Dots react around the pointer up to', value: 110, min: 0, max: 400, step: 5, unit: 'px' },
  { id: 'pin-edge', group: 'Canvas', name: 'Pinned chats stick to the edge from', value: 56, min: 0, max: 200, step: 4, unit: 'px' },
  { id: 'belt-speed', group: 'Canvas', name: 'Speed of conveyor belts', value: 0.95, min: 0.1, max: 4, step: 0.05, unit: '×' },
  { id: 'pointer-idle', group: 'Canvas', name: 'Others’ pointers disappear after', value: 8000, min: 1000, max: 60000, step: 500, unit: 'ms' },
  { id: 'closer', group: 'Everywhere', name: 'A click on an opened picture zooms in at least', value: 2, min: 1.2, max: 6, step: 0.1, unit: '×' },
  { id: 'star-hold', group: 'Everywhere', name: 'Holding the star shows folders after', value: 500, min: 150, max: 2000, step: 50, unit: 'ms' },
  { id: 'hint-delay', group: 'Everywhere', name: 'Small cards appear after', value: 260, min: 0, max: 2000, step: 20, unit: 'ms' },
  { id: 'toast-time', group: 'Everywhere', name: 'Messages stay for', value: 4000, min: 1000, max: 20000, step: 250, unit: 'ms' },
  { id: 'toast-undo', group: 'Everywhere', name: 'Messages with a button stay for', value: 7000, min: 1000, max: 30000, step: 250, unit: 'ms' },
  { id: 'recent-chats', group: 'Everywhere', name: 'Chats under “Send to a chat”', value: 9, min: 3, max: 30, step: 1 },
  { id: 'search-results', group: 'Everywhere', name: 'Results in quick search', value: 40, min: 5, max: 100, step: 5 },
  { id: 'rest-after', group: 'Everywhere', name: 'Decoration rests when nobody moves for', value: 30000, min: 5000, max: 600000, step: 5000, unit: 'ms' },
  { id: 'away-after', group: 'Everywhere', name: 'Notifications go to your other devices after', value: 300000, min: 60000, max: 3600000, step: 60000, unit: 'ms' },
  { id: 'tour-page', group: 'Everywhere', name: 'Pages of a tour turn after', value: 7500, min: 2000, max: 30000, step: 500, unit: 'ms' },
  { id: 'effect-rest', group: 'Everywhere', name: 'Profile effects rest between two plays for', value: 5000, min: 0, max: 60000, step: 500, unit: 'ms' },
  { id: 'wall-gap', group: 'Picture walls', name: 'Space between pictures', value: 8, min: 0, max: 40, step: 1, unit: 'px' },
  { id: 'wall-small', group: 'Picture walls', name: 'Width of small pictures, about', value: 120, min: 60, max: 400, step: 10, unit: 'px' },
  { id: 'wall-medium', group: 'Picture walls', name: 'Width of medium pictures, about', value: 190, min: 80, max: 600, step: 10, unit: 'px' },
  { id: 'wall-large', group: 'Picture walls', name: 'Width of large pictures, about', value: 300, min: 120, max: 900, step: 10, unit: 'px' },
] as const satisfies readonly Knob[]
export type KnobId = (typeof all)[number]['id']
export const KNOBS: readonly Knob[] = all

const usual = new Map(KNOBS.map(k => [k.id, k.value])), own = new Map<string, number | boolean>()
type Of<I extends KnobId> = Extract<(typeof all)[number], { id: I }>['value'] extends boolean ? boolean : number
export const knob = <I extends KnobId>(id: I): Of<I> => (own.get(id) ?? usual.get(id)) as Of<I>
/** What fits a knob, or undefined. */
export function fitting(id: string, v: number | boolean) {
  const k = KNOBS.find(k => k.id === id)
  if (!k || typeof v !== typeof k.value) return undefined
  return typeof v === 'number' ? Math.min(k.max!, Math.max(k.min!, v)) : v
}
const ears = new Set<() => void>()
let turned = 0
/** For what's drawn with knobs, as in ArtWall.tsx: when one was turned. */
export const heard = (f: () => void) => { ears.add(f); return () => { ears.delete(f) } }
export const turns = () => turned
/** Only the dev suite calls this. */
export function turn(to: Record<string, number | boolean>) {
  own.clear()
  for (const [id, v] of Object.entries(to)) { const f = fitting(id, v); if (f !== undefined) own.set(id, f) }
  turned++; for (const f of ears) f()
}
