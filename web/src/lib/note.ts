/** What a note is made of: lines of a kind, with formatted text. Kept as Markdown, so it can be read and pasted anywhere, and older notes just work. */
export type Mark = 'b' | 'i' | 's' | 'c'
export interface Run { t: string; b?: boolean; i?: boolean; s?: boolean; c?: boolean; href?: string }
export type Kind = 'p' | 'h1' | 'h2' | 'h3' | 'ul' | 'ol' | 'todo' | 'quote' | 'hr' | 'pic'
/** `in` is how far lists are indented. `pic` is the id of a picture in the note's gallery, `size` how wide it is. */
export interface Line { k: Kind; in: number; done?: boolean; runs: Run[]; pic?: string; size?: 's' | 'm'; alt?: string }
/** A place in the text: which line, and how many visible characters into it. */
export interface Spot { line: number; at: number }

export const MAX_NOTE = 40_000
export const listy = (k: Kind) => k === 'ul' || k === 'ol' || k === 'todo'
export const solid = (k: Kind) => k === 'hr' || k === 'pic'
export const plain = (l: Line) => l.runs.map(r => r.t).join('')
export const empty = (): Line => ({ k: 'p', in: 0, runs: [] })

const like = (a: Run, b: Run) => !!a.b === !!b.b && !!a.i === !!b.i && !!a.s === !!b.s && !!a.c === !!b.c && a.href === b.href
/** Without empty ones, and neighbours that look the same joined. */
export function tidy(runs: Run[]): Run[] {
  const out: Run[] = []
  for (const r of runs) { const last = out.at(-1); if (!r.t) continue; if (last && like(last, r)) out[out.length - 1] = { ...last, t: last.t + r.t }; else out.push(Object.fromEntries(Object.entries(r).filter(([, v]) => v)) as unknown as Run) }
  return out
}
export function cut(runs: Run[], from: number, to = Infinity): Run[] {
  let pos = 0
  return tidy(runs.flatMap(r => { const a = Math.max(0, from - pos), b = Math.min(r.t.length, to - pos); pos += r.t.length; return a < b ? [{ ...r, t: r.t.slice(a, b) }] : [] }))
}

const ADDRESS = /https?:\/\/[^\s<>"'`]+[^\s<>"'`.,;:!?)\]*~]/y, LINK = /\[([^[\]]+)\]\((https?:\/\/[^\s()]+(?:\([^\s()]*\)[^\s()]*)?)\)/y, CODE = /`([^`]+)`/y
const edge = (c: string | undefined) => !c || /[\s\p{P}\p{S}]/u.test(c), blank = (c: string | undefined) => !c || /\s/.test(c)
const SIGNS = [['**', 'b'], ['~~', 's'], ['*', 'i']] as const
/**
 * Bold, slanted and struck switch on and off on their own, so they may overlap in any way. A marker has to touch what it marks and needs its other half.
 * A single star may also not sit inside a word, so 2*3*4 stays as it is. In there, <i> does it.
 */
export function parseRuns(s: string, over: Omit<Run, 't'> = {}): Run[] {
  const out: Run[] = [], on: Omit<Run, 't'> = { ...over }, put = (t: string, more?: Partial<Run>) => { out.push({ ...on, ...more, t }) }
  const at = (r: RegExp, i: number) => { r.lastIndex = i; return s.match(r) }
  let i = 0, seen = ''
  /** Its other half, further on. */
  const other = (sign: string, from: number) => { for (let j = s.indexOf(sign, from); j >= 0; j = s.indexOf(sign, j + 1)) if (j > from && !blank(s[j - 1]) && (sign !== '*' || (s[j + 1] === '*' ? s[j - 1] === '*' || s[j + 2] === '*' : edge(s[j + 1])))) return true; return false }
  next: while (i < s.length) {
    let m = at(CODE, i)
    if (m) { put(m[1], { c: true }); seen = m[1]; i += m[0].length; continue }
    if (!over.href && (m = at(LINK, i))) { for (const r of parseRuns(m[1], { ...on, href: m[2] })) out.push(r); seen = 'x'; i += m[0].length; continue }
    if (!over.href && s[i] === 'h' && edge(seen.at(-1)) && (m = at(ADDRESS, i))) { put(m[0], { href: m[0] }); seen = m[0]; i += m[0].length; continue }
    if (!on.i && s.startsWith('<i>', i) && s.indexOf('</i>', i) > i + 3) { on.i = true; i += 3; continue }
    if (on.i && s.startsWith('</i>', i)) { on.i = over.i; i += 4; continue }
    for (const [sign, mark] of SIGNS) if (s.startsWith(sign, i)) {
      const to = i + sign.length
      if (on[mark] && !over[mark] ? !blank(seen.at(-1)) && (mark !== 'i' || edge(s[to])) : !on[mark] && !blank(s[to]) && (mark !== 'i' || (s[to] !== '*' && seen.at(-1) !== '*' && edge(seen.at(-1)))) && other(sign, to)) { on[mark] = on[mark] ? undefined : true; i = to; continue next }
    }
    put(s[i]); seen = s[i]; i++
  }
  return tidy(out)
}
/** Text of a line, and where each visible character ended up in it. */
export function writeRuns(given: Run[]) {
  const list = tidy(given)
  if (list.every(r => !r.b && !r.i && !r.s && !r.c && !r.href)) { const md = list.map(r => r.t).join(''); return { md, map: Array.from({ length: md.length + 1 }, (_, i) => i) } }
  // Marked spaces at an edge aren't, or the markers wouldn't touch anything.
  const chars = list.flatMap(r => r.t.split('').map(t => ({ ...r, t, c: r.c && !r.t.includes('`') })))
  const gap = (x: (typeof chars)[number] | undefined) => !x || (/\s/.test(x.t) && !x.c)
  for (const f of ['b', 'i', 's'] as const) for (const [from, by] of [[0, 1], [chars.length - 1, -1]]) for (let i = from; chars[i]; i += by) if (chars[i][f] && gap(chars[i]) && (!chars[i - by]?.[f] || chars[i - by].href !== chars[i].href)) chars[i][f] = undefined
  const wish = JSON.stringify(looks(chars))
  const go = (safe: boolean) => {
    let md = '', now: Partial<Run> = {}
    const map: number[] = [], shut = (to: Partial<Run>) => { for (const [f, sign] of [['i', safe ? '</i>' : '*'], ['s', '~~'], ['b', '**']] as const) if (now[f] && !to[f]) md += sign }
    const open = (to: Partial<Run>) => { for (const [f, sign] of [['b', '**'], ['s', '~~'], ['i', safe ? '<i>' : '*']] as const) if (to[f] && !now[f]) md += sign }
    chars.forEach((x, i) => {
      const start = !i || chars[i - 1].href !== x.href, stop = i === chars.length - 1 || chars[i + 1].href !== x.href
      if (start) named = !!x.href && (safe || !chars.slice(i, i + x.href.length).every((c, k) => c.t === x.href![k]))
      if (now.c && (!x.c || start)) md += '`'
      const to = start ? {} : x
      if (!start) shut(to)
      if (start && named) md += '['
      if (start) now = {}
      const fresh = x.c && (!now.c || start)
      open(x)
      if (fresh) md += '`'
      map.push(md.length); md += x.t
      now = x
      if (stop) { if (x.c) md += '`'; shut({}); if (named) md += `](${x.href})`; now = {} }
    })
    map.push(md.length)
    return { md, map }
  }
  /** Whether the link being written shows something else than its address. */
  let named = false
  const easy = go(false)
  return JSON.stringify(looks(parseRuns(easy.md))) === wish ? easy : go(true)
}
const looks = (runs: Run[]) => tidy(runs).map(r => [r.t, !!r.b, !!r.i, !!r.s, !!r.c, r.href ?? ''])

const PIC = /^!\[([^\]\n]*)\]\(pic:([\w-]{8,64})(?:\/([sm]))?\)$/
export function parseLine(s: string): Line {
  const pic = s.match(PIC)
  if (pic) return { k: 'pic', in: 0, runs: [], pic: pic[2], alt: pic[1], ...(pic[3] && { size: pic[3] as 's' | 'm' }) }
  if (/^(---+|\*\*\*+)$/.test(s)) return { k: 'hr', in: 0, runs: [] }
  const [, gap, rest] = s.match(/^([ \t]*)(.*)$/s)!, deep = Math.min(6, Math.floor(gap.replace(/\t/g, '  ').length / 2))
  let m: RegExpMatchArray | null
  if ((m = rest.match(/^[-*] ?\[([ xX])\] (.*)$/s)) || (m = rest.match(/^[-*] ?\[([ xX])\]()$/))) return { k: 'todo', in: deep, done: m[1] !== ' ', runs: parseRuns(m[2]) }
  if ((m = rest.match(/^[-*•] (.*)$/s)) || (m = rest.match(/^[-*•]()$/) && gap ? rest.match(/^.()$/) : null)) return { k: 'ul', in: deep, runs: parseRuns(m[1]) }
  if ((m = rest.match(/^\d{1,4}[.)] (.*)$/s))) return { k: 'ol', in: deep, runs: parseRuns(m[1]) }
  if ((m = s.match(/^(#{1,3}) (.*)$/s))) return { k: `h${m[1].length}` as Kind, in: 0, runs: parseRuns(m[2]) }
  if ((m = s.match(/^> ?(.*)$/s))) return { k: 'quote', in: 0, runs: parseRuns(m[1]) }
  return { k: 'p', in: 0, runs: parseRuns(s) }
}
export const parse = (text: string): Line[] => text.replace(/\r\n?/g, '\n').split('\n').map(parseLine)

/** The number each line of a numbered list has. */
export function numbers(lines: Line[]): (number | null)[] {
  const at: number[] = []
  return lines.map(l => { if (!listy(l.k)) { at.length = 0; return null } at.length = l.in + 1; if (l.k !== 'ol') { at[l.in] = 0; return null } return (at[l.in] = (at[l.in] ?? 0) + 1) })
}
const front = (l: Line, n: number | null) => ({ p: '', h1: '# ', h2: '## ', h3: '### ', quote: '> ', hr: '', pic: '', ul: `${'  '.repeat(l.in)}- `, ol: `${'  '.repeat(l.in)}${n ?? 1}. `, todo: `${'  '.repeat(l.in)}- [${l.done ? 'x' : ' '}] ` })[l.k]
function writeLine(l: Line, n: number | null): { md: string; map: number[] } {
  if (l.k === 'hr') return { md: '---', map: [0] }
  if (l.k === 'pic') return { md: `![${(l.alt ?? '').replace(/[[\]\n]/g, '')}](pic:${l.pic}${l.size ? `/${l.size}` : ''})`, map: [0] }
  const { md, map } = writeRuns(l.runs), start = front(l, n)
  return { md: start + md, map: map.map(i => i + start.length) }
}
export const write = (lines: Line[]) => { const n = numbers(lines); return lines.map((l, i) => writeLine(l, n[i]).md).join('\n') }

/** Where a spot is in the Markdown, and back. For following changes by others. */
export function offsetOf(lines: Line[], s: Spot): number {
  const n = numbers(lines)
  let pos = 0
  for (let i = 0; i < lines.length; i++) { const { md, map } = writeLine(lines[i], n[i]); if (i === s.line) return pos + (map[Math.min(s.at, map.length - 1)] ?? 0); pos += md.length + 1 }
  return pos
}
export function spotOf(lines: Line[], offset: number): Spot {
  const n = numbers(lines)
  let pos = 0
  for (let i = 0; i < lines.length; i++) { const { md, map } = writeLine(lines[i], n[i]); if (offset <= pos + md.length) { const at = map.findIndex(m => pos + m >= offset); return { line: i, at: at < 0 ? map.length - 1 : at } } pos += md.length + 1 }
  return { line: lines.length - 1, at: plain(lines[lines.length - 1]).length }
}

/* ---------- Editing. Each gives back new lines and where the caret goes. ---------- */
export interface Edit { lines: Line[]; caret: Spot; to?: Spot }
export function remove(lines: Line[], a: Spot, b: Spot): Edit {
  const first = lines[a.line], last = lines[b.line]
  // A picture or line that's selected as a whole goes too.
  if (solid(first.k) && a.line === b.line) return { lines: lines.length > 1 ? lines.filter((_, i) => i !== a.line) : [empty()], caret: { line: Math.max(0, a.line - 1), at: a.line ? plain(lines[a.line - 1]).length : 0 } }
  if (a.line === b.line && a.at === b.at) return { lines, caret: a }
  // Nothing is left, so nothing stays of what it was.
  if (!a.line && !a.at && b.line === lines.length - 1 && (solid(last.k) || b.at >= plain(last).length)) return { lines: [empty()], caret: { line: 0, at: 0 } }
  const joined: Line = solid(first.k) ? { ...empty(), runs: solid(last.k) ? [] : cut(last.runs, b.at) } : { ...first, runs: tidy([...cut(first.runs, 0, a.at), ...(solid(last.k) ? [] : cut(last.runs, b.at))]) }
  return { lines: [...lines.slice(0, a.line), joined, ...lines.slice(b.line + 1)], caret: { line: a.line, at: solid(first.k) ? 0 : a.at } }
}
export function split(lines: Line[], at: Spot): Edit {
  const l = lines[at.line], put = (...now: Line[]) => [...lines.slice(0, at.line), ...now, ...lines.slice(at.line + 1)]
  if (solid(l.k)) return { lines: put(l, empty()), caret: { line: at.line + 1, at: 0 } }
  // Enter on an empty entry ends the list.
  if (l.k !== 'p' && !plain(l)) return { lines: put(l.in ? { ...l, in: l.in - 1 } : empty()), caret: at }
  const heading = /^h/.test(l.k), rest = cut(l.runs, at.at)
  const next: Line = heading ? { ...empty(), runs: rest } : { ...l, done: l.k === 'todo' ? false : undefined, runs: rest }
  if (heading && !at.at) return { lines: put(empty(), l), caret: { line: at.line + 1, at: 0 } }
  return { lines: put({ ...l, runs: cut(l.runs, 0, at.at) }, next), caret: { line: at.line + 1, at: 0 } }
}
/** Backspace at the start of a line. */
export function backspace(lines: Line[], line: number): Edit {
  const l = lines[line], up = lines[line - 1]
  if (l.in) return { lines: lines.map((x, i) => (i === line ? { ...x, in: x.in - 1 } : x)), caret: { line, at: 0 } }
  if (l.k !== 'p' && !solid(l.k)) return { lines: lines.map((x, i) => (i === line ? { ...empty(), runs: x.runs } : x)), caret: { line, at: 0 } }
  if (!up) return { lines, caret: { line, at: 0 } }
  if (solid(up.k)) return { lines: lines.filter((_, i) => i !== line - 1), caret: { line: line - 1, at: 0 } }
  return remove(lines, { line: line - 1, at: plain(up).length }, { line, at: 0 })
}
export function insert(lines: Line[], at: Spot, text: string): Edit {
  const l = lines[at.line], add = parse(text), put = (now: Line[]) => [...lines.slice(0, at.line), ...now, ...lines.slice(at.line + 1)]
  if (solid(l.k)) return { lines: put([l, ...add]), caret: { line: at.line + add.length, at: plain(add.at(-1)!).length } }
  const head = cut(l.runs, 0, at.at), tail = cut(l.runs, at.at), [first] = add
  // The first line keeps what it is, unless there's nothing on it yet. Text goes in as it was copied if it's in the middle of code or a line.
  const start: Line = plain(l) || l.k !== 'p' ? (solid(first.k) ? l : { ...l, runs: tidy([...head, ...(first.k === 'p' || !plain(l) ? first.runs : parseRuns(text.split('\n')[0]))]) }) : first
  const list = solid(first.k) && (plain(l) || l.k !== 'p') ? [{ ...l, runs: head }, ...add] : [start, ...add.slice(1)], last = list.at(-1)!, end = plain(last).length
  if (solid(last.k)) { list.push({ ...empty(), runs: tail }); return { lines: put(list), caret: { line: at.line + list.length - 1, at: 0 } } }
  list[list.length - 1] = { ...last, runs: tidy([...last.runs, ...tail]) }
  return { lines: put(list), caret: { line: at.line + list.length - 1, at: end } }
}
const ends = (lines: Line[], a: Spot, b: Spot, i: number) => [i === a.line ? a.at : 0, i === b.line ? b.at : plain(lines[i]).length] as const
export function marked(lines: Line[], a: Spot, b: Spot, m: Mark): boolean {
  const all = lines.slice(a.line, b.line + 1).flatMap((_, k) => cut(lines[a.line + k].runs, ...ends(lines, a, b, a.line + k))).filter(r => r.t.trim())
  return all.length > 0 && all.every(r => r[m])
}
/** Changes how the text between two spots looks. */
export function restyle(lines: Line[], a: Spot, b: Spot, p: Partial<Omit<Run, 't'>>): Line[] {
  return lines.map((l, i) => { if (i < a.line || i > b.line || solid(l.k)) return l; const [from, to] = ends(lines, a, b, i); return { ...l, runs: tidy([...cut(l.runs, 0, from), ...cut(l.runs, from, to).map(r => ({ ...r, ...p })), ...cut(l.runs, to)]) } })
}
/** Makes lines a list, heading and so on. If they are that already, plain text again. */
export function become(lines: Line[], from: number, to: number, k: Kind): Line[] {
  const all = lines.slice(from, to + 1).filter(l => !solid(l.k)), off = all.length > 0 && all.every(l => l.k === k)
  return lines.map((l, i) => (i < from || i > to || solid(l.k) ? l : { k: off ? 'p' : k, in: listy(k) && !off ? l.in : 0, runs: l.runs, ...(k === 'todo' && !off && { done: false }) }))
}
export const indent = (lines: Line[], from: number, to: number, by: number) => lines.map((l, i) => (i < from || i > to || !listy(l.k) ? l : { ...l, in: Math.max(0, Math.min(6, l.in + by, by > 0 && i === from ? (i && listy(lines[i - 1].k) ? lines[i - 1].in + 1 : 0) : 6)) }))
/** What was typed at the start of a plain line turns it into something else: # for a heading, - for a list, [] for a checkbox. */
export function shortcut(l: Line): { line: Line; ate: number } | null {
  if (l.k !== 'p' && l.k !== 'ul') return null
  const text = plain(l), m = l.k === 'ul' ? text.match(/^\[([ xX]?)\] /) : text.match(/^(#{1,3}|[-*•]|\d{1,3}[.)]|>|(?:- ?)?\[[ xX]?\]) /)
  if (!m || l.runs[0]?.c || l.runs[0]?.href) return null
  const t = m[1], k: Kind = l.k === 'ul' || t.includes('[') ? 'todo' : /^#/.test(t) ? `h${t.length}` as Kind : /^\d/.test(t) ? 'ol' : t === '>' ? 'quote' : 'ul'
  return { line: { k, in: l.in, runs: cut(l.runs, m[0].length), ...(k === 'todo' && { done: /[xX]/.test(m[0]) }) }, ate: m[0].length }
}
/** For lists of blocks and searches: only the words. */
export const words = (text: string) => parse(text).filter(l => !solid(l.k)).map(plain).filter(t => t.trim()).join(' ')
/** Ids of the pictures in it. */
export const picsIn = (text: string) => parse(text).flatMap(l => (l.pic ? [l.pic] : []))
