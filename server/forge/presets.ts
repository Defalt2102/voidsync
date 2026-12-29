/** The presets of the owner's Forge, with what they changed in them. Newer versions keep them in files, older ones among their options. */
import type { ForgePreset, ForgeShape } from '../../shared/types.ts'

/** Reads a file in Forge's own folder. Null if it isn't there or isn't handed out. */
export type ReadFile = (path: string) => Promise<Buffer | null>
interface Known { model: (saved: unknown) => string; module: (saved: unknown) => string | null; scheduler: (label: string) => string }
export interface Presets { all: ForgePreset[]; now: string; /** What each stores its model as on the graphics card. */ dtypes: Map<string, string> }

const obj = (x: unknown): Record<string, any> => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, any> : {})
const str = (x: unknown) => (typeof x === 'string' ? x.trim() : '')
const num = (x: unknown, most: number) => (typeof x === 'number' && x > 0 ? Math.min(most, x) : 0)
const side = (x: unknown) => { const n = num(x, 2048); return n && Math.max(256, Math.round(n / 8) * 8) }
export const base = (path: unknown) => str(path).split(/[\\/]/).at(-1)!
const same = (s: string) => (/^(automatic|use same.*)$/i.test(s) ? '' : s)

export async function presets(read: ReadFile, options: Record<string, any>, flags: Record<string, any>, known: Known): Promise<Presets> {
  const json = async (name: string) => { try { return JSON.parse((await read(`presets/${name}.json`))?.toString() ?? 'null') } catch { return null } }
  const built = await json('builtin'), dtypes = new Map<string, string>()
  const shape = (x: any, guide: string | null): ForgeShape => ({
    sampler: same(str(x?.sampler)), scheduler: known.scheduler(same(str(x?.scheduler))), steps: Math.round(num(x?.step ?? x?.steps, 150)), cfg: num(x?.cfg, 30), w: side(x?.width), h: side(x?.height), guide: guide ? num(x?.[guide], 24) || null : null,
    count: Math.min(4, Math.max(1, Math.round(num(x?.batch_size, 4)))),
  })
  const modules = (x: unknown) => (Array.isArray(x) ? x.flatMap(m => known.module(m) ?? []) : [])
  let all: ForgePreset[]
  if (Array.isArray(built)) {
    // Changed ones of its own replace them, and people's own come after.
    const [changed, own] = [obj(await json('overrides')), await json('user')], saved = obj(options.forge_preset_models), off = Array.isArray(flags.disable_preset) ? flags.disable_preset : [], by = new Map<string, ForgePreset>()
    for (const p of [...built.map(b => changed[b?.arch] ?? b), ...(Array.isArray(own) ? own : own ? [own] : [])]) {
      const name = str(p?.name), arch = str(p?.arch)
      if (!name || off.includes(arch)) continue
      const guide = arch === 'flux' ? (p.distill ? 'dcfg' : null) : p.shift ? 'shift' : null, m = obj(saved[name])
      dtypes.set(name, str(m.dtype) || 'Automatic')
      // A film's batch is its length. One picture is what this makes.
      const make = shape(p.t2i, guide)
      by.set(name, { name, arch, model: known.model(m.checkpoint), modules: modules(m.modules), make: p.fps > 1 ? { ...make, count: 1 } : make, hires: shape(p.hr, guide), label: guide && (guide === 'dcfg' ? 'Distilled CFG' : 'Shift') })
    }
    all = [...by.values()]
    if (flags.sort_preset) all.sort((a, b) => (a.name < b.name ? -1 : 1))
  } else {
    all = Object.keys(options).flatMap(k => k.match(/^(\w+)_t2i_sampler$/)?.[1] ?? []).map(n => {
      const o = (k: string) => options[`${n}_t2i_${k}`], extra = o('d_cfg') ?? o('dcfg'), shown = extra !== undefined && options[`${n}_show_shift`] !== false
      const make = shape({ sampler: o('sampler'), scheduler: o('scheduler'), step: o('step') ?? o('steps'), cfg: o('cfg'), width: o('width'), height: o('height'), extra }, shown ? 'extra' : null)
      return { name: n, arch: n, model: known.model(options[`forge_checkpoint_${n}`]), modules: modules(options[`forge_additional_modules_${n}`]), make, hires: { ...make, sampler: '', scheduler: '', steps: 0, w: 0, h: 0, cfg: num(o('hr_cfg'), 30), guide: shown ? num(o('hr_d_cfg') ?? o('hr_dcfg'), 24) || null : null }, label: shown ? (n === 'flux' ? 'Distilled CFG' : 'Shift') : null }
    })
  }
  return { all, now: all.some(p => p.name === options.forge_preset) ? options.forge_preset : '', dtypes }
}
