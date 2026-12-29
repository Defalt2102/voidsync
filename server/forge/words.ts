/** Tags and chants from the tag completion people have in Forge (a1111-sd-webui-tagcomplete): its own files, found and written the way it's set there. */
import { isExplicit, refused } from '../../shared/forge.ts'
import type { ForgeWord } from '../../shared/types.ts'
import type { ReadFile } from './presets.ts'

type Options = Record<string, any>
interface Tag { name: string; group: number; count: number; also: string; /** What a search looks through. */ in: string; own: string }
interface Chant { name: string; terms: string; content: string; color: number }
const HOME = 'extensions/a1111-sd-webui-tagcomplete/tags', OLD = 10 * 60_000, SOON = 15_000
const fits = (name: unknown, end: string): name is string => typeof name === 'string' && name.toLowerCase().endsWith(end) && !/[\\/:]|\.\./.test(name)
/** The API leaves out what extensions added, so these are read from Forge's settings file, and from its page as it opened. Empty without the extension. */
export async function wordOptions(read: ReadFile, api: Options, page: Options): Promise<Options> {
  const mine = (o: unknown): Options => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => k.startsWith('tac_')))
  const saved = await read('config.json').then(b => mine(JSON.parse(b?.toString().replace(/^\uFEFF/, '') ?? 'null'))).catch(() => ({}))
  const there = { ...mine(page), ...mine(api), ...saved }
  // Never changed there, so it's as it came.
  return Object.keys(there).length || (await read('tmp/tagAutocompletePath.txt').catch(() => null)) ? { tac_tagFile: 'danbooru.csv', tac_chantFile: 'demo-chants.json', ...there } : {}
}
export const hasTags = (o: Options) => fits(o.tac_tagFile, '.csv')
export const hasChants = (o: Options) => fits(o.tac_chantFile, '.json')

/** Something about the files that people can put right. */
export class Broken extends Error {}
/** Lines of a CSV. Only few of them have quotes. */
export function csv(text: string): string[][] {
  return text.split(/\r?\n/).filter(Boolean).map(l => (l.includes('"') ? [...l.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m => (m[1]?.replace(/""/g, '"') ?? m[2]).trim()) : l.split(',').map(x => x.trim())))
}

export function words(read: ReadFile, /** Changes when the file does. */ stamp: (path: string) => Promise<string>) {
  /** Files are kept, as the lists are some megabytes, and read again once they changed. */
  const held = new Map<string, { at: number; stamp: string; got: Promise<any> }>()
  async function home() { const p = (await read('tmp/tagAutocompletePath.txt'))?.toString().trim() ?? ''; return p && !/\.\.|:\/\//.test(p) ? p.replace(/\\/g, '/').replace(/\/$/, '') : HOME }
  let place = { at: 0, is: Promise.resolve(HOME) }
  async function list<T>(name: string, make: (text: string) => T, none: T): Promise<T> {
    if (Date.now() - place.at > OLD) { const now = { at: Date.now(), is: home() }; place = now; now.is.catch(() => { if (place === now) place.at = 0 }) }
    const path = `${await place.is}/${name}`, had = held.get(path)
    if (had && Date.now() - had.at < SOON) return had.got
    const is = await stamp(path)
    if (had && is && had.stamp === is) { had.at = Date.now(); return had.got }
    const now = { at: Date.now(), stamp: is, got: read(path).then(b => (b ? make(b.toString('utf8').replace(/^\uFEFF/, '')) : none)) }
    held.set(path, now)
    now.got.catch(() => { if (held.get(path) === now) held.delete(path) })
    return now.got
  }

  async function tags(o: Options): Promise<Tag[]> {
    const to = fits(o['tac_translation.translationFile'], '.csv') ? await list(o['tac_translation.translationFile'], t => new Map(csv(t).map(r => [r[0], (o['tac_translation.oldFormat'] && r[2]) || r[1] || ''])), new Map<string, string>()) : new Map<string, string>()
    const make = (extra: boolean) => (t: string): Tag[] => {
      const all = csv(t).filter(r => r[0]).map(([name, group, count, also = '', also2 = '']) => ({ name, group: Number(group) || 0, count: extra ? 0 : Number(count) || 0, also, in: `${name},${also},${to.get(name) ?? also2}`.toLowerCase(), own: `${name}`.toLowerCase() }))
      return extra ? all : all.sort((a, b) => b.count - a.count)
    }
    const [main, more] = await Promise.all([hasTags(o) ? list(o.tac_tagFile, make(false), []) : [], fits(o['tac_extra.extraFile'], '.csv') ? list(o['tac_extra.extraFile'], make(true), []) : []])
    return o['tac_extra.addMode'] === 'Insert after' ? [...main, ...more] : more.length ? [...more, ...main] : main
  }
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  function written(t: Tag, o: Options): string {
    const as = String(o['tac_undersocreReplacementExclusionList'] ?? '').split(',').map(s => s.trim()).includes(t.name) || o.tac_replaceUnderscores === false ? t.name : t.name.replaceAll('_', ' ')
    const safe = o.tac_escapeParentheses === false ? as : as.replace(/[()[\]]/g, '\\$&')
    return o.tac_artistInsertAt && t.group === 1 && !safe.startsWith('@') ? `@${safe}` : safe
  }
  /** `typed` is everything since the last comma. If nothing is called that, its last words are tried. `used` is how much of it gets replaced. */
  async function find(typed: string, o: Options, negative: boolean): Promise<{ words: ForgeWord[]; used: string; end: string }> {
    const end = `${o.tac_appendComma === false ? '' : ','}${o.tac_appendSpace === false ? '' : ' '}`, none = { words: [], used: '', end }
    if (!hasTags(o) || (negative && o['tac_activeIn.negativePrompts'] === false)) return none
    const all = await tags(o), most = Math.min(20, Math.max(5, Number(o.tac_maxResults) || 5)), alias = o['tac_alias.searchByAlias'] !== false
    for (let rest = typed.trimStart(), i = 0; rest.trim().length > 1 && i < 5; rest = rest.replace(/^\S+\s*/, ''), i++) {
      const q = rest.trim().toLowerCase().replace(/\\/g, '').replace(/\s+/g, '_'), any = q.startsWith('*'), look = new RegExp(`${any ? '' : '(?:^|[^a-z])'}${escape(any ? q.slice(1) : q)}`), out: ForgeWord[] = []
      if (q.length < 2) break
      for (const t of all) {
        if (!look.test(alias ? t.in : t.own) || (!negative && refused(`${t.name}, ${t.also}`, false))) continue
        const by = look.test(t.own) ? '' : t.in.split(',').find(a => look.test(a)) ?? ''
        out.push({ kind: 'tag', text: written(t, o), name: t.name.replaceAll('_', ' '), detail: by.replaceAll('_', ' '), group: t.group, count: t.count })
        if (out.length >= most) break
      }
      if (out.length) return { words: out, used: rest, end }
    }
    return none
  }
  /** `negative`: for what shouldn't be in it. Only there can they name what's never made. */
  async function chants(q: string, o: Options, most: number, negative: boolean): Promise<{ words: ForgeWord[]; more: number; from: string }> {
    const from = String(o.tac_chantFile ?? '')
    const all = hasChants(o) ? await list<Chant[] | null>(from, t => {
      let read: unknown
      try { read = JSON.parse(t) } catch (e) { throw new Broken(`Forge’s chant file ${from} isn’t valid JSON, so nothing in it can be read. ${e instanceof Error ? e.message : ''}`.trim()) }
      return (Array.isArray(read) ? read as Partial<Chant>[] : []).filter(c => typeof c?.content === 'string' && c.content.trim()).map(c => ({ name: String(c.name || c.terms || c.content!.slice(0, 60)), terms: String(c.terms ?? ''), content: c.content!.trim(), color: Number(c.color) || 0 }))
    }, null) : []
    if (!all) throw new Broken(`Forge doesn’t hand out its chant file ${from}. Is it still in the tag completion’s folder?`)
    const parts = q.toLowerCase().split(/\s+/).filter(Boolean), fits = all.filter(c => { const t = `${c.name} ${c.terms}`.toLowerCase(); return parts.every(p => t.includes(p)) })
    // In a long list what people added themselves is at the end.
    const hits = parts.length || all.length <= most ? fits : fits.toReversed(), out: ForgeWord[] = []
    for (const c of hits) {
      if (out.length >= most) break
      if (negative || !refused(`${c.name}, ${c.content}`, isExplicit(c.content))) out.push({ kind: 'chant', text: c.content, name: c.name, detail: c.content.slice(0, 200), group: c.color, count: 0 })
    }
    return { words: out, more: Math.max(0, hits.length - out.length), from }
  }
  return { find, chants }
}
