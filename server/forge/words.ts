/** Tags and chants from the tag completion people have in Forge (a1111-sd-webui-tagcomplete): its own files, found and written the way it's set there. */
import { isExplicit, refused } from '../../shared/forge.ts'
import type { ForgeWord } from '../../shared/types.ts'
import type { ReadFile } from './presets.ts'

type Options = Record<string, any>
interface Tag { name: string; group: number; count: number; also: string; /** What a search looks through. */ in: string; own: string }
interface Chant { name: string; terms: string; content: string; color: number }
const HOME = 'extensions/a1111-sd-webui-tagcomplete/tags', OLD = 10 * 60_000, SOON = 30_000
const fits = (name: unknown, end: string): name is string => typeof name === 'string' && name.toLowerCase().endsWith(end) && !/[\\/:]|\.\./.test(name)
export const hasTags = (o: Options) => fits(o.tac_tagFile, '.csv')
export const hasChants = (o: Options) => fits(o.tac_chantFile, '.json')

/** Lines of a CSV. Only few of them have quotes. */
export function csv(text: string): string[][] {
  return text.split(/\r?\n/).filter(Boolean).map(l => (l.includes('"') ? [...l.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m => (m[1]?.replace(/""/g, '"') ?? m[2]).trim()) : l.split(',').map(x => x.trim())))
}

export function words(read: ReadFile) {
  /** Files are kept for a while: the lists are some megabytes. Small ones are looked at again soon, as those are the ones people write in. */
  const held = new Map<string, { at: number; big: boolean; got: Promise<any> }>()
  async function home() { const p = (await read('tmp/tagAutocompletePath.txt'))?.toString().trim() ?? ''; return p && !/\.\.|:\/\//.test(p) ? p.replace(/\\/g, '/').replace(/\/$/, '') : HOME }
  function hold<T>(key: string, get: () => Promise<{ big: boolean; it: T }>): Promise<T> {
    const had = held.get(key)
    if (had && Date.now() - had.at < (had.big ? OLD : SOON)) return had.got
    const now = { at: Date.now(), big: false, got: get().then(r => { now.big = r.big; return r.it }) }
    held.set(key, now)
    now.got.catch(() => { if (held.get(key) === now) held.delete(key) })
    return now.got
  }
  const list = <T>(name: string, make: (text: string) => T, none: T) => hold(name, async () => { const b = await read(`${await hold('home', async () => ({ big: true, it: await home() }))}/${name}`); return { big: !!b && b.length > 500_000, it: b ? make(b.toString('utf8').replace(/^\uFEFF/, '')) : none } })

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
        if (!look.test(alias ? t.in : t.own) || refused(`${t.name}, ${t.also}`, false)) continue
        const by = look.test(t.own) ? '' : t.in.split(',').find(a => look.test(a)) ?? ''
        out.push({ kind: 'tag', text: written(t, o), name: t.name.replaceAll('_', ' '), detail: by.replaceAll('_', ' '), group: t.group, count: t.count })
        if (out.length >= most) break
      }
      if (out.length) return { words: out, used: rest, end }
    }
    return none
  }
  async function chants(q: string, o: Options, most: number): Promise<{ words: ForgeWord[]; more: number }> {
    const all = hasChants(o) ? await list(o.tac_chantFile, t => (JSON.parse(t) as Partial<Chant>[]).filter((c): c is Chant => typeof c?.content === 'string' && typeof c.name === 'string').map(c => ({ ...c, terms: String(c.terms ?? '') })), []) : []
    const parts = q.toLowerCase().split(/\s+/).filter(Boolean), hits = all.filter(c => { const t = `${c.name} ${c.terms}`.toLowerCase(); return parts.every(p => t.includes(p)) }), out: ForgeWord[] = []
    for (const c of hits) {
      if (out.length >= most) break
      const text = c.content.trim()
      if (text && !refused(`${c.name}, ${text}`, isExplicit(text))) out.push({ kind: 'chant', text, name: c.name, detail: text.slice(0, 200), group: Number(c.color) || 0, count: 0 })
    }
    return { words: out, more: Math.max(0, hits.length - out.length) }
  }
  return { find, chants }
}
