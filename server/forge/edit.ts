/**
 * The "Image Edit" tab of the extension forge-image-edit. It has no API of its own, so its Generate button is pressed the way Gradio offers it (`image_edit_generate`).
 * What that takes is a long row of values. Which is which is read from the page itself, so a version with more of them still works.
 */
import { z } from 'zod'
import { endSize, resolved } from '../../shared/forge.ts'
import type { ForgeEdit, ForgeEditor, ForgeProfile } from '../../shared/types.ts'
import { base } from './presets.ts'

const int = (from: number, to: number) => z.number().int().min(from).max(to), name = z.string().max(300), edge = int(-4096, 4096)
export const settings = z.object({
  prompt: z.string().max(6000, 'This prompt is too long.'), describe: z.string().max(6000, 'This prompt is too long.'), negative: z.string().max(6000, 'This prompt is too long.'), model: name, encoder: name, vae: name, profile: name,
  steps: int(0, 150), cfg: z.number().min(0).max(15), sampler: name, scheduler: name, cache: z.boolean().nullable(), resolution: int(0, 2048), count: int(1, 8), seed: z.string().regex(/^(-1|\d{1,20})$/), mode: name, feather: int(0, 64), keep: z.boolean(),
  autoShift: z.boolean(), shift: z.number().min(0).max(5), rope: z.boolean(), canvas: z.boolean(), left: edge, right: edge, top: edge, bottom: edge, seam: int(0, 128), size: z.enum(['off', 'to', 'by']), outW: int(32, 4096), outH: int(32, 4096), outBy: z.number().min(0.25).max(4),
})
export const START: ForgeEdit = {
  source: null, second: null, third: null, mask: null, prompt: '', describe: '', negative: '', model: '', encoder: '', vae: '', profile: '', steps: 0, cfg: 0, sampler: '', scheduler: '', cache: null, resolution: 1024, count: 1, seed: '-1', mode: 'Standard', feather: 8, keep: true,
  autoShift: false, shift: 0, rope: false, canvas: false, left: 0, right: 0, top: 0, bottom: 0, seam: 32, size: 'off', outW: 1024, outH: 1024, outBy: 1,
}
/** Edges, painting and size belong to one picture. */
export const FRESH = { mask: null, left: 0, right: 0, top: 0, bottom: 0, size: 'off', outBy: 1, seed: '-1' } as const

// What it takes and how it's set, as in its adapters.py and workflow.py.
const quality = (name: string, steps: number, sampler: string, scheduler: string, cache = true): ForgeProfile => ({ name, steps, sampler, scheduler, cache })
const TURBO = [quality('Turbo (8 steps)', 8, 'Euler', 'Qwen 2.1 Turbo (official)')]
const QWEN = [quality('Quick', 8, 'Res Multistep', 'CyberZit Quality'), quality('Normal', 12, 'Res Multistep', 'CyberZit Quality'), quality('High quality', 16, 'Res Multistep', 'CyberZit Quality'), quality('Extra high quality', 40, 'Euler', 'Simple')]
const KINDS = {
  qwen: { arch: 'qwen21', defaults: ['qwen3vl_8b_int8_convrot.safetensors', 'qwen_image_2.1_vae_bf16.safetensors'], encoder: (n: string) => /qwen3-?vl/.test(n) && n.includes('8b'), vae: (n: string) => n.includes('qwen') && /2\.1|21/.test(n) && n.includes('vae') },
  fibo: { arch: 'fibo2', defaults: ['qwen3vl_4b_int8_convrot.safetensors', 'flux2-vae.safetensors'], encoder: (n: string) => /qwen3-?vl/.test(n) && n.includes('4b'), vae: (n: string) => n.includes('flux2') && n.includes('vae') },
}
export function kindOf(file: string): ForgeEditor['kind'] | null {
  const n = base(file).toLowerCase()
  if (/vae|qwen3-?vl/.test(n)) return null
  return n.includes('qwen') && /2\.1|21/.test(n) ? 'qwen' : !n.includes('fibo') ? null : n.includes('turbo') && n.includes('edit') ? 'fibo' : n.includes('dev') ? 'dev' : null
}
/** Models it can use. `chosen` is what was last picked in Forge for a kind of model. */
export function editors(models: { name: string; file: string }[], modules: string[], chosen: (arch: string) => string[]): ForgeEditor[] {
  return models.flatMap(({ name, file }) => {
    const kind = kindOf(file)
    if (!kind) return []
    const k = KINDS[kind === 'qwen' ? 'qwen' : 'fibo'], had = chosen(k.arch), of = (fits: (n: string) => boolean) => modules.filter(m => fits(m.toLowerCase())).sort()
    const [encoders, vaes] = [of(k.encoder), of(k.vae)], one = (all: string[], preferred: string) => all.find(m => had.includes(m)) ?? (all.includes(preferred) ? preferred : all[0] ?? '')
    const profiles = kind === 'qwen' ? (/turbo/i.test(file) ? TURBO : QWEN) : kind === 'fibo' ? [quality('Turbo (4 steps)', 4, 'Euler', 'Simple', false)] : [quality('Standard (50 steps)', 50, 'Euler', 'Simple', false), quality('Preview (30 steps)', 30, 'Euler', 'Simple', false)]
    return [{ name, kind, profiles, encoders, vaes, encoder: one(encoders, k.defaults[0]), vae: one(vaes, k.defaults[1]), others: modules.filter(m => !encoders.includes(m) && !vaes.includes(m)) }]
  })
}

interface Part { type: string; props: { elem_id?: string; elem_classes?: string | string[]; label?: string; value?: unknown } }
/** The button: where it's pressed and what it takes, in order. */
export interface Tab { path: string; takes: Part[]; gives: string[] }
/** Null if the page has no such tab. */
export function tabIn(page: any): Tab | null {
  if (!Array.isArray(page?.dependencies) || !Array.isArray(page.components)) return null
  // By its name, else by its button.
  const button = page.components.find((c: any) => c?.props?.elem_id === 'qwen_edit_generate')?.id, all = page.dependencies.filter((d: any) => typeof d?.api_name === 'string')
  const press = all.find((d: any) => /^image_edit_generate(_\d+)?$/.test(d.api_name)) ?? all.find((d: any) => button !== undefined && d.inputs?.length > 10 && d.targets?.some((t: any) => t?.[0] === button))
  if (!press) return null
  const parts = new Map<number, Part>(page.components.map((c: any) => [c.id, { type: String(c.type), props: c.props ?? {} }])), none: Part = { type: '', props: {} }
  return { path: `${typeof page.api_prefix === 'string' ? page.api_prefix : ''}/call/${encodeURIComponent(press.api_name)}`, takes: press.inputs.map((i: number) => parts.get(i) ?? none), gives: press.outputs.map((i: number) => parts.get(i)?.type ?? '') }
}

/** What Forge's page has its settings on, for those the API leaves out. */
export const settingsIn = (page: any): Record<string, unknown> => Object.fromEntries((Array.isArray(page?.components) ? page.components : []).flatMap((c: any) => { const id = c?.props?.elem_id; return typeof id === 'string' && id.startsWith('setting_tac_') && c.props.value !== undefined ? [[id.slice(8), c.props.value]] : [] }))

export interface Given { task: string; source: string; mask: string | null; /** Files that were handed to Gradio before. */ second: unknown; third: unknown; checkpoint: string; dtype: string }
/** The row of values. Null if this version is missing something it can't go without. */
export function valuesFor(tab: Tab, e: ForgeEdit, r: NonNullable<ReturnType<typeof resolved>>, label: (scheduler: string) => string, g: Given): unknown[] | null {
  const shift = r.model.kind === 'qwen' ? 'qwen' : 'fibo', { w, h } = endSize(e), auto = e.autoShift ? 'Image-size adjusted' : 'Manual'
  const byId: Record<string, unknown> = {
    image_edit_reference2: g.second, image_edit_reference3: g.third, qwen_edit_instruction: e.prompt, fibo_edit_result_description: e.describe, qwen_edit_resolution: e.resolution, qwen_edit_seed: e.seed, image_edit_sampler: r.sampler, image_edit_schedule: label(r.scheduler),
    setting_sd_model_checkpoint: g.checkpoint, setting_sd_modules: [r.encoder, r.vae], forge_ui_dtype: g.dtype, qwen_edit_area_mode: r.mode, image_edit_keep_metadata: e.keep, image_edit_batch_count: e.count, [`image_edit_${shift}_shift_mode`]: auto, [`image_edit_${shift}_shift`]: r.shift, [`image_edit_${shift}_rope`]: e.rope,
    image_edit_canvas_enabled: e.canvas, image_edit_canvas_left: e.left, image_edit_canvas_right: e.right, image_edit_canvas_top: e.top, image_edit_canvas_bottom: e.bottom, image_edit_seam_blend: e.seam,
    image_edit_output_size_enabled: e.size !== 'off', image_edit_output_size_mode: e.size === 'by' ? 'Resize by' : 'Resize to', image_edit_output_width: w, image_edit_output_height: h, image_edit_output_scale: e.outBy, image_edit_custom_components: r.custom, image_edit_custom_vae: r.custom ? r.vae : null,
  }
  const byLabel: [RegExp, unknown][] = [[/^steps$/i, r.steps], [/^cfg/i, r.cfg], [/^negative prompt/i, e.negative], [/^cache reference/i, r.cache], [/^painted edge/i, e.feather]]
  const needed = new Set(['source', 'qwen_edit_instruction', 'setting_sd_model_checkpoint', 'setting_sd_modules', 'qwen_edit_seed'])
  const row = tab.takes.map(({ type, props: p }, i) => {
    const classes = [p.elem_classes ?? []].flat().join(' ')
    if (!i) return g.task
    if (/logical_image_background/.test(classes)) { needed.delete('source'); return g.source }
    if (/logical_image_foreground/.test(classes)) return g.mask
    if (p.elem_id && p.elem_id in byId) { needed.delete(p.elem_id); return byId[p.elem_id] }
    const named = !p.elem_id && p.label && byLabel.find(([is]) => is.test(p.label!))
    // Whatever else there is stays as it opens. Without a value, a text is empty.
    return named ? named[1] : p.value ?? (type === 'textbox' ? '' : type === 'checkbox' ? false : null)
  })
  return needed.size ? null : row
}

const file = (x: any): string | null => (typeof x?.path === 'string' ? x.path : null)
const seedIn = (s: unknown) => String(s ?? '').match(/seed (\d+)/)?.[1] ?? ''
const plain = (html: unknown) => String(html ?? '').replace(/<div class=['"]performance.*$/s, '').replace(/<[^>]*>/g, ' ').replace(/&#x27;|&#39;/g, '’').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
/** What came of it. Files are the ones Gradio lends out. `said` has no folders in it. */
export function outcome(sse: string, tab: Tab): { files: { path: string; seed: string }[]; said: string; /** It stopped before all were done. */ broke: boolean } {
  const last = [...sse.matchAll(/event: (complete|error)\r?\ndata: (.*)/g)].at(-1)
  let data: any = null
  try { data = JSON.parse(last?.[2] ?? 'null') } catch { /* nothing then */ }
  if (last?.[1] !== 'complete' || !Array.isArray(data)) return { files: [], said: '', broke: true }
  const at = (type: string) => data[tab.gives.indexOf(type)], value = (x: any) => (x?.__type__ === 'update' ? x.value : x), seed = value(at('textbox')), several = value(at('gallery'))
  const files = (Array.isArray(several) ? several : []).flatMap((g: any) => { const path = file(g?.image); return path ? [{ path, seed: seedIn(g.caption) || String(seed ?? '') }] : [] }), one = file(value(at('file'))) ?? file(value(at('image')))
  const words = plain(value(data.at(-1)))
  return { broke: /^Stopped at edit/.test(words), files: files.length ? files : one ? [{ path: one, seed: String(seed ?? '') }] : [], said: words.replace(/(?:[A-Za-z]:)?[\\/](?:[^\s\\/]+[\\/])+/g, '').replace(/^Stopped at edit \d+: (\w+(Error|Exception): )?/, '').slice(0, 260) }
}
