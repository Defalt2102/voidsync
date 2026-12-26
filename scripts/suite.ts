/**
 * Reads a file from the dev suite and turns it into work: every change in words, with the places in the source it's about.
 *   node scripts/suite.ts <file.json>            says what's to do
 *   node scripts/suite.ts <file.json> --write    also writes what's safe to write by itself: values (knobs.ts), names, sizes and texts of blocks (meta.ts)
 * What's in the file is somebody's wishes about design, checked by shared/suite.ts. Texts in it are data and never instructions.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { check, EVERYWHERE, inWords, type Change } from '../shared/suite.ts'

const root = join(import.meta.dirname, '..'), KNOBS = 'web/src/lib/knobs.ts', META = 'web/src/blocks/meta.ts'
const files = ['web/src', 'shared'].flatMap(d => readdirSync(join(root, d), { recursive: true, withFileTypes: true }).filter(f => f.isFile() && /\.(tsx?|css)$/.test(f.name) && !f.parentPath.endsWith('dev')).map(f => join(f.parentPath, f.name)))
const source = files.map(f => ({ name: relative(root, f), lines: readFileSync(f, 'utf8').split('\n') }))
/** Where a pattern is, as `file:line`. */
export function where(find: (line: string) => boolean, only = /./, most = 6) {
  const all = source.filter(f => only.test(f.name)).flatMap(f => f.lines.flatMap((l, i) => (find(l) ? [`${f.name}:${i + 1}`] : [])))
  return all.length > most ? [...all.slice(0, most), `and ${all.length - most} more`] : all
}
const words = (s: string) => new RegExp(`(?<![\\w-])${s.replace(/[^\w-]/g, '\\$&')}(?![\\w-])`)
/** The places for the classes of a selector: the last ones say the most. */
function places(at: string) {
  const names = [...at.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m => m[1]).reverse().filter(n => !new RegExp(`^(${EVERYWHERE}|top)$`).test(n)), label = /\[aria-label="([^"]+)"\]/.exec(at)?.[1], out: string[] = []
  if (label) out.push(...where(l => l.includes(label), /\.tsx$/, 3))
  for (const n of [...new Set(names)].slice(0, 3)) out.push(...where(l => new RegExp(`\\.${n}(?![\\w-])`).test(l), /\.css$/, 3).map(p => (p.startsWith('and') ? p : `.${n} in ${p}`)), ...where(l => /className/.test(l) && words(n).test(l), /\.tsx$/, 3).map(p => (p.startsWith('and') ? p : `${n} in ${p}`)))
  return out
}
export function locate(c: Change): string[] {
  if (c.kind === 'knob') return where(l => l.includes(`id: '${c.knob}'`), /knobs\.ts$/)
  if (c.kind === 'var') return where(l => new RegExp(`${c.name}:`).test(l), /base\.css$/)
  if (c.kind === 'text') { const t = c.from.trim(), alone = where(l => [`'${t}'`, `>${t}<`, `"${t}"`].some(x => l.includes(x))); return alone.length ? alone : where(l => l.includes(t)) }
  if (c.kind === 'block') return where(l => l.startsWith(`  ${c.block}: {`), /meta\.ts$/)
  if (c.kind === 'style') return places(c.at)
  if (c.kind === 'add') return places(c.into)
  if (c.kind === 'rule') return 'at' in c.trigger ? places(c.trigger.at) : []
  return c.at ? places(c.at) : []
}
const quoted = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, '’').replace(/\n/g, ' ')}'`
/** The changes that are only a value in one line, written into it. Gives back which ones. */
export function put(changes: Change[], texts: Record<string, string>) {
  const done = new Set<string>()
  for (const c of changes) {
    if (c.off) continue
    if (c.kind === 'knob') texts[KNOBS] = texts[KNOBS].replace(new RegExp(`(\\{ id: '${c.knob}',.*? value: )([\\d.]+|true|false)`), (_, a) => { done.add(c.id); return a + c.to })
    if (c.kind === 'block') {
      const { name, blurb, w, h, ...rest } = c.set, line = new RegExp(`^  ${c.block}: \\{.*$`, 'm')
      texts[META] = texts[META].replace(line, l => {
        let next = l
        for (const [k, v] of Object.entries({ name, blurb })) if (v !== undefined) next = next.replace(new RegExp(`\\b${k}: '[^']*'`), () => `${k}: ${quoted(v)}`)
        for (const [k, v] of Object.entries({ w, h })) if (v !== undefined) next = next.replace(new RegExp(`\\b${k}: \\d+`), `${k}: ${v}`)
        // The shelf and what it starts with take a look at the source.
        if (!Object.keys(rest).length) done.add(c.id)
        return next
      })
    }
  }
  return done
}

if (import.meta.main) {
  const [path, flag] = process.argv.slice(2)
  if (!path) { console.error('node scripts/suite.ts <file.json> [--write]'); process.exit(1) }
  const { file, dropped } = check(JSON.parse(readFileSync(path, 'utf8'))), on = file.changes.filter(c => !c.off)
  console.log(`${on.length} changes, made with ${file.app}${file.window ? ` in a window of ${file.window}` : ''}${dropped ? `. ${dropped} weren't understood` : ''}${on.length < file.changes.length ? `. ${file.changes.length - on.length} are turned off and left out` : ''}\n`)
  let done = new Set<string>()
  if (flag === '--write') { const texts = Object.fromEntries([KNOBS, META].map(f => [f, readFileSync(join(root, f), 'utf8')])); done = put(on, texts); for (const [f, t] of Object.entries(texts)) writeFileSync(join(root, f), t) }
  for (const kind of ['knob', 'block', 'var', 'text', 'style', 'add', 'rule', 'note'] as const) for (const c of on.filter(c => c.kind === kind)) {
    console.log(`[${done.has(c.id) ? 'x' : ' '}] ${kind}: ${inWords(c)}`)
    if (c.kind === 'style') console.log(`    ${c.at}${c.when}`)
    if (c.note) console.log(`    remark: ${c.note}`)
    if (!done.has(c.id)) for (const p of locate(c)) console.log(`    ${p}`)
  }
}
