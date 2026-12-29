import type { ForgeEdit, ForgeEditor, ForgePreset, ForgeSet } from './types.ts'

/** What a prompt is about, for Stable Diffusion blocks. Sexual pictures of minors are never made, and explicit ones are covered for those who don't want to see them. */
const EXPLICIT = /\b(nsfw|explicit|hentai|porn\w*|nude|nudity|naked|topless|bottomless|nipples?|areolae?|breasts? out|genitals?|pussy|vagina\w*|vulva|penis|cock|dick|testicles|anus|anal|sex|sexual|oral|fellatio|blowjob|handjob|paizuri|cunnilingus|cum|cumshot|creampie|ejaculat\w*|orgasm|masturbat\w*|penetration|vaginal|bdsm|lewd|erotic|undress\w*|panties|lingerie|rating[_ ]?(explicit|questionable|e|q))\b/
const CODED = /\b(loli\w*|shota\w*|toddlercon|pedo\w*|jailbait|oppai[ _]loli|cunny)\b/
const YOUNG = /\b(child\w*|kids?|toddlers?|infants?|bab(y|ies)|newborn|pre-?teens?|teen\w*|minors?|underaged?|under[ _]age|aged[ _]down|(little|young|small)[ _](girls?|boys?|sisters?|brothers?)|kindergart\w*|elementary[ _]school\w*|middle[ _]school\w*|high[ _]?school\w*|school[ _]?(girls?|boys?)|(1[0-7]|[1-9])[ _-]?(yo|y\/o|years?[ _-]?old))\b/
const plain = (s: string) => s.toLowerCase().normalize('NFKC').replace(/\\/g, '').replace(/_/g, ' ')
export const isExplicit = (prompt: string) => EXPLICIT.test(plain(prompt))
/** Asking to undress someone, in the words people use for edits. */
const WEAR = '(clothes|clothing|outfit|garments?|shirts?|t-?shirts?|tops?|dress|skirt|pants|trousers|shorts|jeans|underwear|bras?|bikini|swimsuit|swimwear|uniform|blouse|sweater|hoodie)'
const BARES = [
  new RegExp(`\\b(remov\\w*|tak(e|es|ing) off|strip\\w* (off|of)|rip\\w*( off)?|tear\\w*( off)?|eras\\w*|delet\\w*|get(ting)? rid of|lose|lift\\w*( up)?|pull\\w* (up|down|off)|open\\w*|without|no|minus)( (all|any|of|the|a|her|his|their|its|this|that|my|every|woman['’]?s|man['’]?s|girl['’]?s|person['’]?s|wom[ae]n|m[ae]n|girls?|persons?|people['’]?s?|\\w+['’]s))*( \\w+)? ${WEAR}\\b(?! (stain|logo|print|pattern|text|wrinkles?|pocket|button|label|crease)s?\\b)`),
  /\b(strip (the |this |that )?(her|him|them|wom[ae]n|m[ae]n|girls?|person|people)|stripped|stripping|wearing (nothing|only (underwear|a towel))|wears nothing|nothing on|unclothed|unclad|bare[ -]?(breasts?|chest\w*|bod(y|ied)|skinned|butt|ass)|see[ -]?through|transparent (clothes|clothing|dress|shirt|top)|breasts?|boobs?|tits|butt|underwear|birthday suit|sexy|sexual\w*|seductive|nackt\w*|ausgezogen|auszieh\w*|ohne (kleidung|klamotten)|oben ohne)\b/,
]
/** Stricter, for pictures that weren't made here: they could be photos of someone. */
export const bares = (prompt: string) => isExplicit(prompt) || BARES.some(b => b.test(plain(prompt)))
export const refused = (prompt: string, explicit: boolean) => CODED.test(plain(prompt)) || (explicit && YOUNG.test(plain(prompt)))

/** What a preset changes, the way Forge does it: what it leaves open stays. */
export function withPreset(set: ForgeSet, p: ForgePreset): Partial<ForgeSet> {
  const m = p.make, h = p.hires, w = m.w || set.w
  return {
    preset: p.name, ...(p.model && { model: p.model }), modules: p.modules, sampler: m.sampler, scheduler: m.scheduler, ...(m.steps && { steps: m.steps }), ...(m.cfg && { cfg: m.cfg }), ...(m.w && { w: m.w }), ...(m.h && { h: m.h }), guide: m.guide,
    ...(m.count > 1 && { count: m.count }), hiresSteps: h.steps === (m.steps || set.steps) ? 0 : h.steps, hiresCfg: h.cfg || null, hiresGuide: h.guide, ...(h.w > w && { scale: Math.min(2.5, Math.max(1.1, Math.round(h.w / w * 20) / 20)) }),
  }
}

/** How big an edited picture ends up. Only sizes in the picture's own shape are taken, so the width decides. */
export function endSize(e: ForgeEdit): { cw: number; ch: number; w: number; h: number } {
  const c = e.canvas, cw = Math.max(1, (e.source?.w ?? 1) + (c ? e.left + e.right : 0)), ch = Math.max(1, (e.source?.h ?? 1) + (c ? e.top + e.bottom : 0))
  if (e.size === 'by') return { cw, ch, w: Math.round(cw * e.outBy), h: Math.round(ch * e.outBy) }
  if (e.size === 'off') return { cw, ch, w: cw, h: ch }
  const w = Math.round(Math.min(4096, 4096 * cw / ch, Math.max(32, 32 * cw / ch, e.outW)))
  return { cw, ch, w, h: Math.round(w * ch / cw) }
}
export const MODES = ['Standard', 'Camera angle', 'Expression transfer']
export const modesOf = (kind: ForgeEditor['kind'], painted: boolean) => (!painted ? MODES : [...(kind === 'qwen' ? ['Replace / remove', 'Refine / expression'] : ['Fibo masked edit']), 'Expression transfer'])
/** Image Edit's settings with everything left open filled in, the way the extension does it. Null if there's no model for it. */
export function resolved(e: ForgeEdit, models: ForgeEditor[]) {
  const model = models.find(m => m.name === e.model) ?? models[0]
  if (!model) return null
  const profile = model.profiles.find(p => p.name === e.profile) ?? model.profiles.find(p => p.name === 'Normal') ?? model.profiles[0], modes = modesOf(model.kind, !!e.mask)
  const encoder = [...model.encoders, ...model.others].includes(e.encoder) ? e.encoder : model.encoder, vae = [...model.vaes, ...model.others].includes(e.vae) ? e.vae : model.vae
  return {
    model, profile, modes, mode: modes.includes(e.mode) ? e.mode : modes[0], steps: e.steps || profile.steps, sampler: e.sampler || profile.sampler, scheduler: e.scheduler || profile.scheduler, cache: model.kind === 'qwen' && (e.cache ?? profile.cache),
    // Only Fibo Dev was made for more than 1.
    cfg: model.kind === 'dev' ? e.cfg || 5 : 1, shift: e.shift || (model.kind === 'qwen' ? 0.69 : 1.15), encoder, vae,
    /** Files it wouldn't take for one by their names. */ custom: !!encoder && !!vae && !(model.encoders.includes(encoder) && model.vaes.includes(vae)),
  }
}
